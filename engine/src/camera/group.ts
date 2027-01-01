import { Quaternion, Vector3 } from 'three/webgpu';
import type { Game, Person, Target } from '../contract.ts';
import type { Random } from '../core/random.ts';
import type { Eye } from '../engine.ts';
import { Errand, type FilmStyle, headingTo, type Holder, inView, Legs, type Notice, pitchTo, placeOf, ROUND, TRIES, wrap } from './holders.ts';
import { BodyMotion, type Carrier, HOLDS, type HoldId } from './motion.ts';

const RAD = Math.PI / 180, v = new Vector3(), w = new Vector3(), UP = new Vector3(0, 1, 0), q = new Quaternion();
/** Where somebody is: who has just got into a car is in the car. */
const spot = (t: Target, out: Vector3): Vector3 => placeOf((t as { vehicle?: Target | null }).vehicle ?? t, out);
/** Of half the picture's width and height, how far out the outermost of a group may stand. */
const SHARE = 0.68;

/**
 * Several who belong into one picture. Everything that films one thing films this as well: its place is the middle between them. Whoever is out, dead or nowhere yet
 * does not count, as long as somebody is left.
 */
export class Group {
  private readonly all: () => readonly Target[]; private readonly at = new Vector3();
  constructor(all: () => readonly Target[]) { this.all = all; }
  get members(): readonly Target[] { const all = this.all().filter((t) => (t as { mode?: string }).mode !== 'none'), left = all.filter((t) => (t as any).out !== true && (t as any).alive !== false); return left.length ? left : all; }
  get position(): Vector3 {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity; for (const t of this.members) { const p = spot(t, v); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    return x0 < Infinity ? this.at.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2) : this.at;
  }
  /** The zoom at which all of them fit, for a lens at `eye` that looks at the middle; `half` is half the width of the picture one metre away at zoom 1. Below 1 they do not fit. */
  fit(eye: Vector3, half: number, tall = 1.8): number {
    const mid = w.copy(this.position), h = headingTo(eye, mid), e = pitchTo(eye, mid.setY(mid.y + tall / 2)); let zoom = 16;
    for (const t of this.members) { const p = spot(t, v), a = Math.min(1.5, Math.abs(wrap(headingTo(eye, p) - h))); zoom = Math.min(zoom, (SHARE * half) / Math.max(1e-3, Math.tan(a))); for (const y of [0, tall]) { p.y += y; const b = Math.min(1.5, Math.abs(pitchTo(eye, p) - e)); p.y -= y; zoom = Math.min(zoom, (SHARE * 0.75 * half) / Math.max(1e-3, Math.tan(b))); } }
    return zoom;
  }
  /** The wearer of a body, a body for its wearer: for whoever has to look past them. */
  get skip(): unknown[] { return this.members.flatMap((t) => { const q = t as any, b = q.figure ?? q; return [q, b, b?.object, q.vehicle, q.vehicle?.object]; }).filter(Boolean); }
}

/** He goes no further back than this, and screws no wider converter onto the lens. */
const FAR = 12.5, WIDE = 0.62, NEAR = 3.6;
/**
 * The cameraman of those who share a picture. He keeps all of them in it: steps back when they spread, comes closer when they are together, looks for a place from which he sees every one of
 * them. And he keeps to his side, for "up" on a stick is away from him: only when they have walked on for a while he goes round behind them, slowly, or when one of them asks him to.
 */
export class Party implements Holder {
  readonly motion: BodyMotion; readonly position = new Vector3(); private readonly group: Group;
  /** While he has turned to something else they may go where they like. */
  get keeps(): Group | null { return this.turned ? null : this.group; }
  wantsZoom: number | null = 1; subject: Vector3 | null = null; face: Vector3 | null = null;
  private g: Game; private s: FilmStyle; private rng: Random; private onCut: () => void; private vel = new Vector3(); private c: Carrier; private feet: any; private readonly legs: Legs;
  private time = 0; private started = false; private goal: Vector3 | null = null; private route: Vector3[] = []; private scout = 0; private replan = 0; private lost = 0;
  /** Where he looks, a moment late; where they were; how they move as a whole, and since when. */
  private aim = new Vector3(); private last = new Vector3(); private going = new Vector3(); private onward = 0;
  /** From where he wants to see them: heading from their middle to him. */
  private bearing = 0; private readonly sent = new Errand();
  private notice: { what: Target | Vector3; from: number; until: number; shot: 0 | 1 | 2; /** Whether he has to turn away for it: found out when he gets to it. */ away: boolean | null } | null = null;

  constructor(g: Game, group: Group, style: FilmStyle, seed: number, rng: Random, onCut: () => void = () => {}) {
    this.g = g; this.group = group; this.s = style; this.rng = rng; this.onCut = onCut; this.motion = new BodyMotion(HOLDS[style.hold], seed); this.feet = { position: this.position, velocity: this.vel, radius: 0.28, height: 1.75 }; this.legs = new Legs(g, this.position, this.vel);
    this.c = { position: this.position, speed: 0, heading: 0, pitch: 0, crouch: 0, onGround: true, stress: 0 };
  }
  get shake(): number { return this.motion.shake; }
  set shake(x: number) { this.motion.shake = x; }
  get handling(): number { return this.motion.handling; }
  get body(): { position: Vector3; speed: number; stepped: boolean } { return { position: this.position, speed: this.c.speed, stepped: this.motion.stepped }; }
  fresh(): void { this.started = false; this.motion.restart(); }
  films(who: unknown, hold: HoldId): boolean { return who === this.group && this.s.hold === hold; }
  change(style: FilmStyle): void { if (JSON.stringify(style) === JSON.stringify(this.s)) return; this.s = style; this.goal = null; this.scout = 0; }
  /** One of them at a time may send him round. */
  orbit(turn: number, by: unknown = null, lead?: number): void { this.sent.ask(turn, headingTo(this.last, this.position), this.time, by, lead); this.scout = Math.min(this.scout, 0.12); }
  due(by?: unknown): number | null { return this.sent.due(headingTo(this.last, this.position), by); }
  /** Something near by is taken into the picture for a while, beside the people. For something behind him, or far from them, he turns away from them. */
  attend(what: Target | Vector3, o: Notice): void { const old = this.notice; if (old && old.what === what && old.until > this.time) { old.until = this.time + o.delay + o.seconds; old.shot = o.shot; return; } this.notice = { what, from: this.time + o.delay, until: this.time + o.delay + o.seconds, shot: o.shot, away: null }; }
  private turned = false;
  private get half(): number { return Math.tan((this.g.engine.view.model.lens.fov * RAD) / 2); }

  /** All that has to be in the picture now. */
  private all(): Vector3[] {
    const list = this.group.members.map((t) => spot(t, new Vector3())), n = this.notice; this.turned = false; if (!n || this.time <= n.from) return list; if (this.time > n.until) { this.notice = null; return list; }
    const p = this.seen(n.what); if (n.away === null) { const mid = this.middle([...list, p], new Vector3()); n.away = this.reach([...list, p], mid, headingTo(mid, this.position)) > FAR || Math.abs(wrap(headingTo(this.position, p) - headingTo(this.position, this.group.position))) > 1; }
    if (n.away) this.turned = true; else list.push(p); return list;
  }
  private seen(what: Target | Vector3): Vector3 { return what instanceof Vector3 ? what.clone() : placeOf(what, new Vector3()); }
  private middle(all: readonly Vector3[], out: Vector3): Vector3 { const lo = v.copy(all[0]!), hi = w.copy(all[0]!); for (const p of all) { lo.min(p); hi.max(p); } return out.addVectors(lo, hi).multiplyScalar(0.5); }
  /** How far away he has to stand on this side of them for all to fit, at this zoom. */
  private reach(all: readonly Vector3[], mid: Vector3, bearing: number, zoom = 1): number {
    const s = Math.sin(bearing), c = -Math.cos(bearing); let far = Math.max(NEAR, this.s.distance + 0.8); for (const p of all) { const x = p.x - mid.x, z = p.z - mid.z; far = Math.max(far, Math.abs(x * c - z * s) / ((SHARE * this.half) / zoom) + x * s + z * c + 0.4, x * s + z * c + NEAR); } return far;
  }
  /** Ground to stand on, room for shoulders and lens, and how many of them one sees from there: all, or null when nobody can stand there. Puts `p` on the ground. */
  private worth(p: Vector3, all: readonly Vector3[], mid: Vector3, skip: unknown[]): number | null {
    const W = this.g.world, q = W.ground(p.x, p.z, mid.y + 1.4) as { y: number; none?: true }, sea = this.legs.water(p.x, q.y, p.z), y = sea ?? q.y; if ((q.none && sea === null) || Math.abs(y - mid.y) > (sea === null ? 2 : 2.6)) return null; p.y = y; const lens = new Vector3(p.x, p.y + 1.55, p.z), to = new Vector3();
    for (const [x, z] of ROUND) if (!W.sees(lens, to.set(p.x + x * 0.42, p.y + 1.35, p.z + z * 0.42))) return null; let n = 0;
    for (const a of all) if (W.sees(lens, to.set(a.x, a.y + 1.35, a.z), skip)) n += (this.asked++ < 24 ? inView(this.g, lens, to, 0.5) : true) ? 1 : 0.45; // leaves before him are better than a wall
    return sea === null ? n : n - all.length; // afloat only where nothing dry will do
  }
  private asked = 0;
  /** The best place near the side he wants: from there he sees all of them, or as many as can be seen. */
  private place(all: readonly Vector3[], mid: Vector3, bearing: number): Vector3 | null {
    const skip = this.group.skip; let best: Vector3 | null = null, most = -Infinity; this.asked = 0;
    for (const [off, k] of TRIES) {
      const b = bearing + off * RAD, far = Math.min(FAR, this.reach(all, mid, b)) * (k > 1 ? 1.2 : k), p = new Vector3(mid.x + Math.sin(b) * far, mid.y, mid.z - Math.cos(b) * far), n = this.worth(p, all, mid, skip); if (n === null) continue;
      const score = n / all.length - Math.abs(off) / 420 - Math.abs(Math.log(k)) * 0.16; if (score > most) { most = score; best = p; } if (n >= all.length - 0.01 && Math.abs(off) < 45) break;
    }
    return best;
  }

  step(dt: number, eye: Eye): void {
    this.time += dt; const all = this.all(); if (!all.length) return; /* nobody is anywhere yet, or nobody any more: he waits where he is */ const mid = this.middle(all, new Vector3()); this.bearing += this.legs.along(this.group.members, () => [this.last, this.aim, this.goal, ...this.route], this.going); if (!this.started) this.begin(all, mid);
    const u = v.subVectors(mid, this.last).divideScalar(dt); this.last.copy(mid); if (u.lengthSq() < 400) this.going.lerp(u, 1 - Math.exp(-dt * 1.6)); const pace = Math.hypot(this.going.x, this.going.z);
    // His side: the one he is on, the one he was sent to, or behind them once they have walked on for a while.
    this.onward = pace > 0.7 ? this.onward + dt : Math.max(0, this.onward - 2 * dt);
    const stands = headingTo(mid, this.position); if (this.sent.angle !== null) this.bearing = stands + this.sent.left(stands, 1.2); else if (this.s.side !== 'any' ? this.onward > 1.2 : this.onward > 4) { const to = Math.atan2(this.going.x, -this.going.z) + (this.s.side === 'front' ? 0 : Math.PI), off = wrap(to - this.bearing), free = this.s.side === 'any' ? 1.2 : 0.55; if (Math.abs(off) > free) this.bearing += Math.sign(off) * Math.min(Math.abs(off) - free, dt * 0.45); }

    // Eyes: how many of them he sees now.
    const lens = new Vector3(this.position.x, this.position.y + 1.55, this.position.z), skip = this.group.skip, seen = all.filter((p) => this.g.world.sees(lens, w.set(p.x, p.y + 1.25, p.z), skip)).length; this.lost = seen ? 0 : this.lost + dt;
    if ((this.scout -= dt) <= 0 || !this.goal) { this.scout = this.sent.angle !== null ? 0.2 : pace > 1 || seen < all.length ? 0.35 : 1; const to = this.place(all, mid, this.bearing); if (to && (!this.goal || to.distanceTo(this.goal) > 0.6 || seen < all.length)) this.goal = to; else this.goal ??= this.position.clone(); }
    const goal = this.goal, off = Math.hypot(goal.x - this.position.x, goal.z - this.position.z), here = Math.hypot(mid.x - this.position.x, mid.z - this.position.z), need = this.reach(all, mid, headingTo(mid, this.position)), close = all.some((p) => Math.hypot(p.x - this.position.x, p.z - this.position.z) < 2.5);
    // Legs: only when it is worth it, or he would never stand still.
    const must = close || seen < all.length || pace > 0.8 || off > 2.2 || here < Math.min(FAR, need) * 0.86 || (this.sent.angle !== null && off > 0.4), dir = new Vector3(); let want = 0;
    if (must && off > 0.3) {
      if ((this.replan -= dt) <= 0) { this.replan = 0.5; this.route = this.g.world.sees(w.copy(this.position).setY(this.position.y + 0.6), v.copy(goal).setY(goal.y + 0.6)) ? [] : this.g.world.path(this.position, goal); }
      while (this.route.length && Math.hypot(this.route[0]!.x - this.position.x, this.route[0]!.z - this.position.z) < 0.45) this.route.shift();
      dir.subVectors(this.route[0] ?? goal, this.position).setY(0); if (close) { const p = all.reduce((a, b) => (Math.hypot(a.x - this.position.x, a.z - this.position.z) < Math.hypot(b.x - this.position.x, b.z - this.position.z) ? a : b)); dir.subVectors(this.position, p).setY(0); }
      want = Math.min(this.s.top, Math.max(0.9, pace * 1.1 + (off - 0.4) * 1.1, this.sent.angle !== null ? Math.min(3.8, 1 + off * 1.8) : 0)); dir.normalize().multiplyScalar(want);
    }
    const gain = 1 - Math.exp(-dt * (want > Math.hypot(this.vel.x, this.vel.z) ? 3 : 5)); this.vel.x += (dir.x - this.vel.x) * gain; this.vel.z += (dir.z - this.vel.z) * gain; this.vel.y -= 9.81 * dt; this.g.world.walk(this.feet, dt); this.legs.floats(dt);
    if (here > 40 || this.lost > this.s.wait) { this.started = false; this.lost = 0; this.onCut(); }

    // Aim: between the outermost, so that both sides have the same room; and as wide as it has to be.
    const from = new Vector3(this.position.x, this.position.y + this.motion.spec.height, this.position.z), h0 = headingTo(from, mid); let a0 = Infinity, a1 = -Infinity, e0 = Infinity, e1 = -Infinity;
    for (const p of all) { const a = wrap(headingTo(from, p) - h0), far = Math.hypot(p.x - from.x, p.z - from.z); a0 = Math.min(a0, a); a1 = Math.max(a1, a); e0 = Math.min(e0, Math.atan2(p.y - from.y, far)); e1 = Math.max(e1, Math.atan2(p.y + 1.8 - from.y, far)); }
    const n = this.turned ? this.notice : null, to = n && this.seen(n.what); if (n && to) { const a = wrap(headingTo(from, to) - h0), man = typeof (n.what as Person).joint === 'function', b = pitchTo(from, to.setY(to.y + (man ? 1.3 : 0.2))); a0 = a1 = a; e0 = b - 0.03 - [0.2, 0.12, 0.07][n.shot]!; e1 = b - 0.03 + [0.2, 0.12, 0.07][n.shot]!; }
    const across = Math.min(1.4, (a1 - a0) / 2), high = Math.min(1.4, (e1 - e0) / 2), fit = Math.min((SHARE * this.half) / Math.max(0.02, Math.tan(across)), (SHARE * 0.75 * this.half) / Math.max(0.02, Math.tan(high)));
    this.wantsZoom = Math.min(n ? this.s.shots[2] : this.s.shots[1], Math.max(WIDE, fit)); const h = h0 + (a0 + a1) / 2, e = (e0 + e1) / 2 + 0.03, reachTo = Math.max(2, here);
    this.aim.lerp(w.set(from.x + Math.sin(h) * Math.cos(e) * reachTo, from.y + Math.sin(e) * reachTo, from.z - Math.cos(h) * Math.cos(e) * reachTo), 1 - Math.exp(-dt / Math.max(0.05, this.s.late)));
    (this.subject ??= new Vector3()).copy(to ?? w.set(mid.x, mid.y + 1.2, mid.z)); const first = n ? null : this.group.members[0] as any, body = (first?.figure ?? first) as Person | undefined; this.face = typeof body?.joint === 'function' ? body.joint('head').getWorldPosition(new Vector3()) : null;
    this.c.heading = headingTo(this.position, this.aim); this.c.pitch = pitchTo(from, this.aim); this.c.speed = Math.hypot(this.vel.x, this.vel.z); this.motion.step(dt, this.c);
    this.sent.step(dt, this.time, headingTo(mid, this.position), this.c.speed > 0.45, this.c.heading, this.motion.heading, n ? 0 : Math.max(0, 0.86 * Math.atan(this.half / Math.max(WIDE, this.g.engine.view.electronics.zoom)) - across)); // as far as the outermost of them stay in
    eye.position.copy(this.motion.position); eye.quaternion.copy(this.motion.quaternion).premultiply(q.setFromAxisAngle(UP, -this.sent.pan));
  }
  /** He is there already: behind them when they come as one, else on the side from which they stand side by side. */
  private begin(all: readonly Vector3[], mid: Vector3): void {
    const heads = this.group.members.map((t) => (t as { heading?: number }).heading).filter((h): h is number => typeof h === 'number').map((h) => h * RAD), x = heads.reduce((s, h) => s + Math.sin(h), 0), z = heads.reduce((s, h) => s + Math.cos(h), 0), as = heads.length && Math.hypot(x, z) > heads.length * 0.4 ? Math.atan2(x, z) : this.rng.range(-3.1, 3.1);
    this.bearing = as + (this.s.side === 'front' ? 0 : Math.PI); const at = this.place(all, mid, this.bearing); if (at) this.position.copy(at); else { this.position.set(mid.x + Math.sin(this.bearing) * 1.2, mid.y, mid.z - Math.cos(this.bearing) * 1.2); const p = this.position; p.y = this.g.world.ground(p.x, p.z, mid.y + 1.2).y; p.y = this.legs.water(p.x, p.y, p.z) ?? p.y; }
    this.goal = at?.clone() ?? null; this.scout = 1; this.vel.setScalar(0); this.route = []; this.last.copy(mid); this.going.setScalar(0); this.onward = 0; this.aim.copy(mid).setY(mid.y + 1); this.started = true; this.lost = 0; this.legs.lands(); this.motion.restart();
  }
  hit(s: number): void { this.motion.hit(s * 4, s * 2, s * 2); }
}
