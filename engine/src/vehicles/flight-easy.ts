import type { Flight } from './flight.ts';

const RAD = Math.PI / 180, G = 9.81, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x), wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** A strip as one lands on it: threshold, the way along it, length. */
export interface Runway { ax: number; ay: number; az: number; dx: number; dz: number; length: number }
/** Height of the land ahead as somebody at this height meets it: a slope, a roof and a wood count, but under a bridge there is room. */
export function met(f: { readonly position: { readonly y: number }; ground(x: number, z: number, from: number): { readonly y: number }; open(x: number, y: number, z: number): boolean; woods(x: number, z: number): number }, x: number, z: number): number {
  const y = f.position.y, top = f.ground(x, z, y + 400).y; return (top > y - 2 && f.open(x, y, z) ? f.ground(x, z, y + 1).y : top) + f.woods(x, z);
}
/** How many seconds ahead it looks at the land; each look a little further than the last, and three count together: nothing wider than a house slips through. */
const AHEAD = [0.8, 1.8, 3.2, 5, 7.5, 11], FURTHER = [1, 1.16, 1.35];

/**
 * The gentle setting for somebody who has never flown, on a sofa, with a stick or with keys. The stick turns the path of the aircraft up
 * and down and leans it to the sides. Let go, and it keeps what was set last: the climb or descent, a turn, or wings level; power and
 * speed are trimmed by themselves. Speed, the ground ahead, a strip in front and the last metres above it are limits to that path, which
 * give way only to somebody who insists. It asks for a bank and an attitude; flight.ts puts them into the surfaces.
 */
export class Easy {
  /** Asked of the surfaces: bank and attitude, and how fast the nose is to turn by itself. Radians. */
  bank = 0; theta = 0; rate = 0;
  /** How much the ground comes at it against its will, 0..1. */
  danger = 0;
  /** The strip it takes to be landed on, and how sure it is of that. */
  strip: Runway | null = null; sure = 0;
  /** Which way it turns from a slope it cannot climb, -1..1, and how much of the last power it takes away before a strip, 0..1. */
  wall = 0; hush = 0;
  /** Let go, the wings come level. Else a turn of more than 16 degrees goes on until somebody ends it. */
  levels = false;
  /** It brings whoever closes the throttle before a strip down to it. Else finding the line and the way down are his; only the last metres stay soft. */
  lands = true;
  /** The strip it rolls on: let go it keeps to the middle. And how hard the feet brake after a landing, 0..1. */
  lane: Runway | null = null; toes = 0;
  private x = 0; private y = 0; private pause = 0; private kept = false; private heading = 0;
  private path = 0; private now = 0; private fix = 0; private even = 0; private energy = 0; private level = false; private height = 0; private calm = 0; private insist = 0; private pushing = 0;
  /** What the last three looks asked for: the climb to stay well clear, just clear, clear of what lies before a strip, and of what stands higher than the ground below. */
  private looks = [0, 1, 2].map(() => [-1.5, -1.5, -1.5, -1.5]);
  private floor = -1.5; private tight = -1.5; private down = -1.5; private free = 0; private tick = 0; private airborne = false; private taking = false;

  /** Somewhere else, at another speed: nothing of what was set last counts any more. */
  forget(): void { this.bank = this.theta = this.rate = this.sure = this.wall = this.hush = this.x = this.y = this.pause = this.path = this.now = this.due = this.fix = this.even = this.energy = this.calm = this.insist = this.pushing = this.free = this.against = this.away = this.leaned = this.leans = this.spread = this.rise = this.gains = this.fast = 0; this.tick = 0; this.danger = 0; this.strip = this.lane = null; this.floor = this.tight = this.down = -1.5; this.level = this.kept = this.airborne = this.taking = this.flew = this.lowered = false; this.own = true; this.notch = -1; this.toes = 0; for (const l of this.looks) l.fill(-1.5); }

  /** Angle of attack that carries the weight at this speed, or a share of it. */
  carries(f: Flight, share = 1): number { const w = f.spec.wing, q = 0.5 * f.sample.density * Math.max(f.now.tas, 12) ** 2 * w.area; return (f.mass * G * share) / q / w.slope + (w.zero - w.incidence + w.washout * 0.45 - f.spec.flaps.lift * f.surfaces.flaps) * RAD; }

  /** Once a step: the land ahead and the strips. `strips`: from both ends. */
  look(f: Flight, dt: number, strips: readonly Runway[]): void {
    const n = f.now, p = f.position, st = f.sticks, S = f.spec.speeds, jet = f.spec.engines[0].kind === 'jet', V = Math.max(n.ground, 12), track = n.track * RAD;
    if (st.flaps !== this.notch) { if (this.notch >= 0) this.own = false; this.notch = st.flaps; } if (f.onGround && n.ground < 1) this.own = true; // somebody has worked the flaps himself: they are his until he stands again
    if (this.fast) this.gains += ((n.tas - this.fast) / dt - this.gains) * Math.min(1, dt * 3); this.fast = n.tas;
    // Flaps somebody has forgotten go in by themselves, notch by notch, once it climbs away at full power.
    this.spread = st.flaps > 0 && st.throttle > 0.9 && n.height > 45 && n.cas > S.approach * 0.9 && n.sink < 0.5 ? this.spread + dt : 0; if (this.spread > 2.5) { st.flaps = this.notch = Math.round(st.flaps) - 1; this.spread = 0; }
    // Wheels that fold come out when it is slow and low. Once each time: who wants to land without them has the last word.
    if (f.spec.folds) {
      const low = n.height < (jet ? 400 : 260) && n.cas < S.approach * 1.55 && st.throttle < 0.62 && !this.taking; if (low && !this.lowered) st.wheels = true; this.lowered = low || (this.lowered && n.height < 500 && st.throttle < 0.9);
    }
    // --- is this a landing? Near the line of a strip and slowing down, or slow with flaps out, wherever that is.
    // With the flaps out more power is only more power, up to nine tenths: who drags it in low has not changed his mind. And who is below the way down to it needs all there is to get there: full power is no going round then.
    const to = this.strip, near = this.sure > 0.5 && f.surfaces.flaps > 0.25, short = near && !!to && p.y - to.ay < Math.hypot(p.x - to.ax, p.z - to.az) * 0.06;
    let best: Runway | null = null, least = 1e9; if (this.lands && (short || st.throttle < (near ? 0.9 : 0.62)) && f.wheelsDown && !this.taking) for (const s of strips) {
      const along = (p.x - s.ax) * s.dx + (p.z - s.az) * s.dz, side = -(p.x - s.ax) * s.dz + (p.z - s.az) * s.dx, off = Math.abs(wrap(Math.atan2(s.dx, -s.dz) - track)), out = -along, far = Math.hypot(p.x - s.ax, p.z - s.az), to = Math.abs(wrap(Math.atan2(s.ax - p.x, -(s.az - p.z)) - track));
      // On its line, or on the way to where it begins; that one only from where it can still turn onto the line before it is there. Further to the side the needle leads round, and a help that pulls the other way would be none.
      if (!(out < 1900 && along < s.length * 0.8 && Math.abs(side) < 45 + Math.max(0, out) * 0.3 && off < (out > 250 ? 1 : 0.55)) && !(far < 1900 && far > 150 && out > 100 && to < 0.6 && off < 1.5 && Math.abs(side) < 45 + (out - 100) * 0.5)) continue; const c = Math.abs(side) + off * 200 + far * 0.05; if (c < least) { least = c; best = s; }
    }
    if (best) this.strip = best; this.sure = clamp(this.sure + (best ? dt * 1.2 : -dt * 0.8), 0, 1); if (!this.sure) this.strip = null;
    // On the way down to it the flaps come out one after the other as she slows down, all of them where it is steep or close: they are what brakes in the air.
    if (this.own && this.strip && this.sure > 0.7 && st.throttle < 0.5 && !f.onGround && (this.wait -= dt) <= 0) {
      const s = this.strip, left = Math.max(1, -((p.x - s.ax) * s.dx + (p.z - s.az) * s.dz)), slow = n.cas / S.approach, k = S.approach / 33, steep = (p.y - s.ay) / (left + 60), most = slow > 1.5 ? 0 : slow > 1.32 ? 1 : left < 420 * k || steep > 0.11 ? 3 : left < 900 * k || steep > 0.08 ? 2 : 1; if (most > st.flaps) { st.flaps = ++this.notch; this.wait = 1.8; }
    }
    const settles = (f.surfaces.flaps > 0.25 && n.cas < S.approach * 1.3 && st.throttle < (f.surfaces.flaps > 0.6 ? 0.92 : 0.62)) || (st.throttle < 0.08 && n.height < 40); this.free = clamp(this.free + (settles ? dt * (st.throttle < 0.08 ? 1.5 : 0.7) : -dt), 0, 1); // slow with flaps, or the throttle closed near the ground
    // Rolling fast with the throttle closed, after a landing or a take-off thought better of, the feet brake by themselves: gently, and harder where the strip ends.
    if (f.onGround) this.flew = n.ground > 14 || (this.flew && st.throttle < 0.1); // and keep standing on them until the throttle opens
    if (this.flew && f.onGround && st.throttle < 0.1) { const s = this.lane, left = s ? Math.max(20, s.length - 15 - ((p.x - s.ax) * s.dx + (p.z - s.az) * s.dz)) : 1e9; this.toes = Math.min(1, this.toes + dt * 1.2, Math.max(0.45, (n.ground * n.ground) / (2 * left) / 2.8)); } else this.toes = 0;
    if (this.tick++ % 6) return;
    if (f.onGround) this.lane = strips.find((s) => { const a = (p.x - s.ax) * s.dx + (p.z - s.az) * s.dz; return a > -60 && a < s.length + 60 && Math.abs(-(p.x - s.ax) * s.dz + (p.z - s.az) * s.dx) < 45 && Math.abs(wrap(Math.atan2(s.dx, -s.dz) - track)) < 0.5; }) ?? null;
    // --- the land: the climb it takes to stay clear of it, with the turn it is in. Straight to there, or down for three more seconds and then up as well as it climbs, whichever asks less.
    const can = Math.asin(clamp(this.energy + (n.cas - S.approach * 1.15) * 0.006, -0.2, 0.9)), soar = V * clamp(Math.sin(can) * 0.4, 0, 0.07), need = (up: number, t: number): number => { const straight = Math.atan2(up, V * t); return t < 3 ? straight : Math.min(straight, Math.atan2(up - soar * (t - 3), V * 3)); };
    const turn = clamp((G / Math.max(12, n.tas)) * Math.tan(clamp(n.bank * RAD, -1, 1)), -0.6, 0.6), room = jet ? 26 : 15; const gap = this.strip ? Math.hypot(p.x - this.strip.ax, p.z - this.strip.az) - 220 : 0; const turnOf = (this.tick - 1) / 6 % 3, seen = this.looks[turnOf]; seen.fill(-1.5); let x = p.x, z = p.z, t0 = 0;
    for (const t1 of AHEAD) { const t = t1 * FURTHER[turnOf], a = track + turn * Math.min(4, (t + t0) / 2), s = V * (t - t0); x += Math.sin(a) * s; z -= Math.cos(a) * s; t0 = t; const y = met(f, x, z), clear = f.stand + 4 + (room - 4) * Math.min(1, t / 3.5); seen[0] = Math.max(seen[0], need(y + clear - p.y, t)); seen[1] = Math.max(seen[1], need(y + f.stand + 1.5 + Math.min(4, t) - p.y, t)); if (V * t < gap) seen[2] = Math.max(seen[2], Math.atan2(y + f.stand + 5 - p.y, V * t)); if (y > p.y - n.height + 10) seen[3] = Math.max(seen[3], Math.atan2(y + clear - p.y, V * t)); }
    const [low, deck, hill, slope] = [0, 1, 2, 3].map((i) => Math.max(this.looks[0][i], this.looks[1][i], this.looks[2][i]));
    let there = -1.5; this.down = -1.5; const s = this.strip; if (s && this.sure) { // no lower than straight to the beginning of the strip
      const out = -((p.x - s.ax) * s.dx + (p.z - s.az) * s.dz), into = Math.min(70, s.length * 0.16); if (out > -into) there = Math.max(hill, Math.atan2(s.ay + f.stand + 0.5 - p.y, Math.max(25, Math.hypot(p.x - s.ax, p.z - s.az) * Math.sign(out) + into)));
      this.down = out > -into ? there : p.y - s.ay - f.stand > 3 ? -4 * RAD : -1.5; // the way down to it
    }
    this.floor = mix(mix(low, there, this.sure), -1.5, this.free * (1 - this.sure)); this.tight = mix(mix(deck, there, this.sure), -1.5, this.free * (1 - this.sure));
    this.hush = clamp(this.hush + (s && this.sure > 0.5 && st.throttle < 0.55 && n.cas > S.approach * 1.22 ? 0.15 : -0.2), 0, 1);
    // --- a slope steeper than it can climb: to the side where the land is lower, if nobody steers the other way.
    if (this.sure > 0.3 || this.free > 0.3 || n.height < 7 || slope < Math.max(can - 0.03, 0.01)) { this.away = Math.max(0, this.away - 0.1); if (!this.away) this.wall = 0; } else {
      const clear = (side: number): number => { let worst = 1e9, a = track, x = p.x, z = p.z; for (let t = 1.5; t <= 13.5; t += 1.5) { a += side * (G / V) * 0.62 * 1.5; x += Math.sin(a) * V * 1.5; z -= Math.cos(a) * V * 1.5; worst = Math.min(worst, p.y + Math.sin(Math.max(-0.02, can * 0.8)) * V * t - f.ground(x, z, p.y + 400).y); } return worst; }; const l = clear(-1), r = clear(1);
      if (!this.wall || Math.abs(l - r) > 30) this.wall = r > l ? 1 : -1; this.away = 1.5;
    }
  }

  /** `h` seconds; `rolling`: on its wheels, or as good as. True if it has set an attitude, false if the wheels carry and the old way of rolling is right. */
  step(h: number, f: Flight, rolling: boolean): boolean {
    const st = f.sticks, n = f.now, S = f.spec.speeds, jet = f.spec.engines[0].kind === 'jet', cas = n.tas * Math.sqrt(f.sample.density / 1.225), V = Math.max(n.tas, 10), phi = n.bank * RAD, theta = n.pitch * RAD, alpha = n.alpha * RAD, G1 = Math.max(0.2, Math.cos(phi));
    // Keys are on or off: the hand behind them moves the stick in a third of a second, and lets it spring back faster.
    // Whoever has never flown steers with his feet as well: here the pedals lean it over like the stick.
    const over = clamp(st.roll + st.yaw * 0.8, -1, 1); this.x = this.slow(this.x, over, h); this.y = this.slow(this.y, st.pitch, h);
    this.leans = Math.abs(over) > 0.6 ? this.leans + h : Math.max(0, this.leans - h * 3); // a tap is a small correction, holding it rolls it over
    const x = this.x, y = this.y, high = Math.max(0, n.height - f.stand), lift = (0.45 * f.sample.density * V * V * f.spec.wing.area * f.spec.wing.slope) / f.mass, gamma = Math.asin(clamp(-n.sink / V, -0.95, 0.95));
    this.rise += (Math.sin(gamma) - this.rise) * Math.min(1, h * 3); this.energy += (clamp(this.gains / G, -1, 1.5) + this.rise - this.energy) * Math.min(1, h * 0.8); // the climb as late as the gain in speed is known
    if (rolling) {
      this.airborne &&= !f.onGround; this.even = this.carries(f); this.now = this.path = this.due = clamp(gamma, -0.1, 0.12); this.fix = 0; this.level = false; this.insist = this.pushing = 0; this.kept = false; this.bank = 0; this.taking = st.throttle > 0.62; return false;
    }
    if (!this.airborne) { this.airborne = true; this.bank = phi; if (!this.even) { this.even = this.carries(f); this.now = this.path = this.due = clamp(gamma, -0.2, 0.2); } }
    if (n.height > 90 || st.throttle < 0.5) this.taking = false;

    // --- to the sides: the stick leans it over. Small banks come back when it is let go, larger ones stay; near the ground the wings stay clear of it.
    // Slow means no steep turns: in a bank the wings have to carry more.
    const stall = (S.approach / 1.3) * Math.sqrt(f.mass / (f.spec.empty + f.spec.fuel * 1.5 + f.spec.load)) * (1 - 0.1 * f.surfaces.flaps) * (1 + 0.12 * f.ice), most = Math.min((jet ? 72 : 52) * RAD, Math.max(12 * RAD, Math.acos(clamp((stall * 1.17 / Math.max(12, cas)) ** 2, 0.2, 0.98)))), roll = jet ? 0.8 + 1.8 * clamp(this.leans * 1.6 - 0.4, 0, 1) : 0.6, clear = Math.min(most, (6 + high * (jet ? 0.8 : 1.3) * (11 / Math.max(11, f.spec.wing.span))) * RAD) * (1 - 0.4 * this.sure * clamp(1.4 - high / 90, 0, 1)), off = Math.abs(over) < 0.04 && Math.abs(x) < 0.05; let want: number;
    const s = this.strip, line = s ? wrap(Math.atan2(s.dx, -s.dz) - n.track * RAD) : 9;
    // Before a strip it turns onto its line by itself, and keeps to it against taps: only who holds the stick over takes it away from there.
    const onto = s && this.sure > 0.5 && Math.abs(line) < 0.8 ? clamp(wrap(line - clamp(Math.atan((-(f.position.x - s.ax) * s.dz + (f.position.z - s.az) * s.dx) / Math.max(150, n.ground * 5.5)), -0.5, 0.5)) * 1.4, -0.38, 0.38) * this.sure : null;
    if (!off) { want = onto === null ? x * most : mix(onto, x * most, clamp(0.2 + this.leans * 1.2, 0, 1)); this.kept = false; } else if (onto !== null) { want = onto; this.kept = false; } else if (!this.levels && !this.kept && Math.abs(this.bank) > (jet ? 12 : 16) * RAD) want = clamp(this.bank, -Math.min(most, 45 * RAD * (jet ? 1.4 : 1)), Math.min(most, 45 * RAD * (jet ? 1.4 : 1))); else {
      if (!this.kept && Math.abs(phi) < 4 * RAD) { this.kept = true; this.heading = n.heading * RAD; } want = 0;
      if (this.kept) want = clamp(wrap(this.heading - n.heading * RAD) * 1.3, -0.16, 0.16);
    }
    // Away from a slope, also against a stick that is pushed over for a moment. Who holds it for longer knows what he does.
    this.against = this.wall && over * this.wall < -0.3 ? this.against + h : Math.max(0, this.against - h * 2);
    if (this.wall && this.against < 2.5) want = this.wall > 0 ? Math.max(want, 34 * RAD) : Math.min(want, -34 * RAD);
    want = clamp(want, -clear, clear);
    // Rolling out of a turn it stops with the wings level for a moment: who corrects late and too much ends there and not in the next turn.
    if (this.pause > 0) { this.pause -= h; want = 0; } else if (want * this.bank < 0 && Math.abs(this.bank) <= roll * h * 1.01 && this.leaned > 13 * RAD) { this.pause = jet ? 0.15 : 0.45; this.leaned = 0; want = 0; }
    this.leaned = Math.max(Math.abs(this.bank), this.leaned - h * 0.2); this.bank += clamp(want - this.bank, -roll * h, roll * h);

    // --- up and down: the stick turns the path, let go it stays.
    // No faster than the wing can bend the path at this speed, and never so that one hangs in the belts.
    const pull = Math.max(0.04, (G * (Math.min(jet ? 5 : 2.6, (cas / stall) ** 2 * 0.92) - G1)) / V), push = (G * (G1 + (jet ? 0.3 : -0.15))) / V, turns = Math.min(jet ? Math.min(24 * RAD, 42 / V) : Math.min(8 * RAD, 4.6 / V), y > 0 ? pull * 0.9 : push * 0.9), busy = Math.abs(st.pitch) > 0.05 || Math.abs(y) > 0.06, top = (jet ? 70 : 20) * RAD;
    if (!busy) this.path = clamp(this.path, this.now - 9 * RAD, this.now + 9 * RAD); // what it could not do is forgotten
    if (busy) { this.path = clamp(this.path + y * turns * (y > 0 && this.sure > 0.5 && high < 7 && cas > S.approach ? 0.4 : 1) * h, Math.max(-top, this.now - 5 * RAD), Math.min(top, this.now + 5 * RAD)); this.level = false; this.calm = 0; } else this.calm += h;
    if (!busy && this.sure > 0.5 && this.down > -1.4) { this.level = false; this.path += clamp(clamp(this.down, -9 * RAD, -1.5 * RAD) - this.path, -3 * RAD * h, 2 * RAD * h) * this.sure; } // let go before a strip it glides to where that begins, also when it has held its height until now
    if (!busy && st.throttle < 0.08 && high < 12 && this.path > -3 * RAD) this.path = Math.max(-3 * RAD, this.path - 2.5 * RAD * h); // throttle closed over the ground and let go: down, before the strip is used up
    if (this.taking && !busy && st.throttle > 0.62) this.path = Math.max(this.path, (jet ? 8 : 5) * RAD); // off the ground at full power and let go: a gentle climb
    this.pushing = st.pitch < -0.6 ? this.pushing + h : 0; this.insist = clamp(this.insist + (this.pushing > (this.wall ? 5 : 2) ? h : -h * 1.5), 0, 1); const firm = clamp((this.pushing - (this.wall ? 12 : 9)) / 1.5, 0, 1); // who pushes on goes down to the grass, and who goes on pushing into it
    // Speed: it neither climbs nor glides slower than it flies well, nor dives faster than it may.
    const slow = stall, climbs = st.throttle > 0.62, easy = climbs ? mix(Math.max(S.off * 1.12, slow * 1.18), S.climb * 0.93, clamp(high / 60, 0, 1)) : slow * 1.28, least = mix(easy, slow * 1.17, clamp(y, 0, 1));
    // Too slow, it lowers the nose a little and not into a dive; with power to spare it climbs with a part of it and gathers speed with the rest.
    const spare = clamp((0.24 * (cas - least)) / G, -0.12 - Math.max(0, slow * 1.12 - cas) * 0.05, 1), limit = high < 4 ? 1.2 : Math.asin(clamp(Math.max(this.energy + spare, cas > slow * 1.14 && this.energy > 0 ? this.energy * 0.4 : -1), -0.6, 0.95)), dive = Math.asin(clamp(this.energy + (0.25 * (cas - f.spec.never * 0.92)) / G, -0.95, 0.6));
    // The last metres: the sink fades with the height that is left, on any ground, at any speed.
    // Too fast over a strip that has begun, it does not float along it but goes down.
    const hasty = jet ? 0 : this.sure * (this.floor < -0.3 ? 1 : 0) * clamp((cas / S.approach - 1.1) * 5, 0, 1), T = clamp(V / 22, 1.7, 3.8) * (1 - 0.35 * hasty), soft = (jet ? 0.6 : 0.5) + 0.45 * hasty, soon = Math.max(0, high - (0.3 + V / 250) * Math.max(0, n.sink + f.rising)), round = Math.asin(clamp((f.rising - soft - 2.2 * this.insist - Math.min(soon / T, Math.sqrt((jet ? 9 : 5) * soon), (jet ? 9 : 4.5) + (jet ? 0.12 : 0.07) * soon)) / V, -0.9, 0.9)), held = Math.max(round, this.floor), under = Math.max(round, mix(mix(this.floor, this.tight, this.insist), -1.5, firm));
    if (!busy && !this.level && this.calm > 1 && Math.abs(this.path) < 0.9 * RAD && high > 20 && limit > this.path) { this.level = true; this.height = f.position.y; }
    let goal = this.path; if (this.level) { goal = clamp((this.height - f.position.y) * 0.14, -1.6, 1.6) / V; if (limit < goal - 0.02 || held > goal + 0.02 || Math.abs(this.height - f.position.y) > 40) this.level = false; }
    goal = Math.min(Math.max(goal, under, dive), Math.max(limit, high < 30 ? round : -1.5)); // near the ground a soft landing comes before speed
    // A path the ground has pushed up is the new one: it does not dive back.
    if (!busy && held > this.path && this.sure < 0.5) this.path += Math.min(held, 3 * RAD) > this.path ? (Math.min(held, 3 * RAD) - this.path) * h * 0.8 : 0;
    const agile = lift / V, quick = under > this.path ? Math.min(5.5, 4.5 * agile) : Math.min(3.2, 1.5 * agile), fast = (jet ? 26 : 13) * RAD; this.rate = clamp((goal - this.now) * quick, -Math.min(fast, push), Math.min(fast, pull)); this.now += this.rate * h;
    this.even += (alpha - ((n.gee - 1) * G) / lift - this.even) * Math.min(1, h * 2.5); this.due += (this.now - this.due) * Math.min(1, h * 2.2); this.fix = clamp(this.fix + (this.due - gamma) * h * 0.5, -0.07, 0.07); // only what it should have reached by now counts
    const miss = clamp((this.due - gamma) * (high < 25 ? 0.8 : 0.5), high < 25 ? 0 : -0.07, 0.07);
    this.theta = clamp(this.now + this.fix + miss + this.even * G1 + ((1 - G1) * G) / lift + (V * this.rate) / lift, -top - 0.1, Math.min(top + 0.2, high < 3 ? f.steep : 9));
    this.danger += (clamp(this.sure > 0.3 || this.free > 0.3 || st.throttle < 0.1 ? 0 : (this.floor - gamma) * 9 - 0.2, 0, 1) - this.danger) * Math.min(1, h * 5);
    return true;
  }
  /** How fast it gains speed through the air, m/s each second: not the speed on the dial, which sinks when the nose goes up. */
  private gains = 0; private fast = 0; private rise = 0;
  private lowered = false; private flew = false; private spread = 0; private own = true; private notch = -1; private wait = 0; private against = 0; private leaned = 0; private leans = 0; private due = 0; private away = 0;
  /** A key pushes the stick over in a third of a second; let go, it springs back in a tenth. */
  private slow(now: number, to: number, h: number): number { if (to === 0 || (now !== 0 && Math.sign(to) !== Math.sign(now))) return now - clamp(now, -9 * h, 9 * h); return now + clamp(to - now, -(to > 0 ? 9 : 2.9) * h, (to > 0 ? 2.9 : 9) * h); }
}
