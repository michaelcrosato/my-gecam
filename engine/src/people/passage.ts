import { Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import type { Passable, World } from '../world/index.ts';
import { OnHandle } from './handle.ts';
import type { Person } from './person.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), tmp = new Vector3();
/** Half as wide as he is, with some air. */
const BODY = 0.27;

/**
 * Through a shut door as people go: he slows down before it, a hand goes to the knob while he still walks, takes hold, and from then on the leaf goes with the hand. If it opens away from him he pushes it and walks after it, and lets go when
 * he is in the doorway. If it comes towards him he stands beside its swing, pulls, and walks round its edge. `shuts`: he shuts it behind him, pulling it after him on the way out, or turning round to it.
 * Places are told as [y, s]: metres from the hinge along the shut leaf, and metres past the doorway, less than nothing before it.
 */
export class Passage {
  readonly door: Passable; private readonly g: Game; private readonly p: Person; private readonly pulls: boolean; private readonly shuts: boolean; private stage: 'comes' | 'takes' | 'opens' | 'goes' | 'turns' | 'shuts' = 'comes'; private t = 0; private all = 0;
  private readonly H: Vector3; private readonly u: Vector3; private readonly n: Vector3; private readonly ahead: number; private readonly w: number; private readonly lock: 'left' | 'right'; private readonly hinge: 'left' | 'right';
  private y: number; private s: number; private v: number; private deg: number; private turning = 0; private hand: OnHandle | null = null; private second: OnHandle | null = null; private readonly pace: number; private readonly start: readonly [number, number]; private floor = 0; private look = false; private from = 0;
  constructor(g: Game, p: Person, door: Passable, o: { pace: number; shuts: boolean }) {
    this.g = g; this.p = p; this.door = door; this.pulls = door.towards(p.position); this.shuts = o.shuts; const f = door.frame; this.H = f.hinge; this.u = f.along; this.n = f.into.clone().multiplyScalar(this.pulls ? -1 : 1); this.w = door.width; this.pace = Math.min(1.35, o.pace); this.v = Math.min(p.speed, this.pace);
    this.ahead = Math.atan2(this.n.x, -this.n.z) / RAD; const right = this.u.x * -this.n.z + this.u.z * this.n.x > 0; this.lock = right ? 'right' : 'left'; this.hinge = right ? 'left' : 'right'; [this.y, this.s] = this.at(p.position); this.deg = door.angle; this.floor = p.position.y;
    // Beside the swing where there is room for him; in a narrow corridor further back, and he steps back as it comes.
    const beside = (y: number, s: number): boolean => { const q = this.world(y, s, new Vector3()), w = g.world as World; return !w.beside(tmp.set(q.x, p.position.y + 0.7, q.z)) && w.sees(new Vector3(p.position.x, p.position.y + 1, p.position.z), new Vector3(q.x, p.position.y + 1, q.z)); };
    this.start = !this.pulls ? [this.w * 0.5 + 0.07, -0.47] : beside(this.w + 0.12, -0.53) ? [this.w + 0.12, -0.53] : beside(this.w * 0.85, -0.72) ? [this.w * 0.85, -0.72] : [this.w * 0.62, -0.86];
  }
  private at(p: Vector3): [number, number] { const x = p.x - this.H.x, z = p.z - this.H.z; return [x * this.u.x + z * this.u.z, x * this.n.x + z * this.n.z]; }
  private world(y: number, s: number, out: Vector3): Vector3 { return out.set(this.H.x + this.u.x * y + this.n.x * s, this.p.position.y, this.H.z + this.u.z * y + this.n.z * s); }
  /** Degrees the leaf has to stand open so that he is clear of it, there. Only where it opens away from him. */
  private clear(y: number, s: number): number { const r = Math.hypot(y, s); return r < BODY + 0.02 ? 90 : (Math.asin(Math.min(1, (BODY + 0.03) / r)) + Math.atan2(s, y)) / RAD; }
  private take(side: 'left' | 'right', go: number): OnHandle { const p = this.p, full = (h: 'left' | 'right') => !!p.holding(h), s = full(side) && !full(side === 'left' ? 'right' : 'left') ? (side === 'left' ? 'right' : 'left') : side, h = new OnHandle(p.body, this.door, s, p.position); h.go = go; p.body.workers.push(h); return h; }
  /** One step towards a place at a speed, along the floor; says how far it still is. */
  private walk(y: number, s: number, v: number, dt: number): number {
    const dy = y - this.y, ds = s - this.s, far = Math.hypot(dy, ds), step = Math.min(far, v * dt); if (far > 1e-4) { this.y += (dy / far) * step; this.s += (ds / far) * step; } return far - step;
  }
  private put(dt: number): void { // what the legs do follows from how he moves
    const p = this.p, q = this.world(this.y, this.s, tmp), vx = (q.x - p.position.x) / dt, vz = (q.z - p.position.z) / dt, k = 1 - Math.exp(-14 * dt); p.velocity.set(p.velocity.x + (vx - p.velocity.x) * k, 0, p.velocity.z + (vz - p.velocity.z) * k); p.position.x = q.x; p.position.z = q.z; this.was.copy(q);
    const f = this.g.world.ground(q.x, q.z, p.position.y + 0.45); if (!f.none && Math.abs(f.y - p.position.y) < 0.6) this.floor = f.y; p.position.y += clamp(this.floor - p.position.y, -2.4 * dt, 2.6 * dt);
  }
  /** Turns towards a heading, and says how far off he still is. */
  private face(h: number, dt: number, fast = 190): number { const p = this.p, d = ((((h - p.heading + 180) % 360) + 360) % 360) - 180, k = clamp(d * (1 - Math.exp(-7 * dt)), -fast * dt, fast * dt); p.turnsBy(k, dt); return Math.abs(d - k); }
  /** Metres from him to the knob, along the floor. */
  private get away(): number { const a = this.deg * RAD, far = this.w - 0.066, k = this.pulls ? -1 : 1; return Math.hypot(Math.cos(a) * far - this.y, k * Math.sin(a) * far - this.s); }
  /** Where he stands to push it home that he has come through: at the end of the open leaf, by its outer knob, before it when it is shut. Where a wall is right behind the leaf he stands in the room and has it by the knob he sees. `deg`: how far it is open. */
  private behind(deg: number): readonly [y: number, s: number] {
    const w = this.w; if (this.outer === null) { const W = this.g.world as World, free = (y: number, s: number): boolean => { const q = this.world(y, s, new Vector3()); return !W.beside(tmp.set(q.x, this.p.position.y + 0.7, q.z)) && !W.beside(tmp.set(q.x, this.p.position.y + 0.3, q.z)); }; this.outer = free(-0.08, w + 0.2) && free(0.1, w + 0.24); }
    if (!this.outer) return deg < 52 ? [w * 0.72, 0.56] : [w * 0.95, w * 1.08]; const k = clamp(deg / 90, 0, 1), e = k * k * (3 - 2 * k); return [w * 0.7 + (-0.06 - w * 0.7) * e, 0.47 + (w + 0.2 - 0.47) * e];
  }
  /** There is room for him behind the open leaf. */ private outer: boolean | null = null;
  private get knob(): number { const q = this.door.grip(this.p.position, { at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), shape: 'knob' }).at, p = this.p.position; return Math.atan2(q.x - p.x, -(q.z - p.z)) / RAD; }

  /** He has got it open. */
  get opened(): boolean { return this.stage !== 'comes' && this.stage !== 'takes'; }
  /** What is left of his way once he is through: on from the point of it that is nearest to him. A new one, from right beside the open leaf, has led people round half the house. False: he is not where it leads. */
  rest(way: Vector3[]): boolean {
    const p = this.p.position; let k = -1, least = 1.3, long = 0; for (let i = 0; i < way.length; i++) { const q = way[i]!; if (i) long += Math.hypot(q.x - way[i - 1]!.x, q.z - way[i - 1]!.z); if (long > 4) break; const far = Math.hypot(q.x - p.x, q.z - p.z); if (this.at(q)[1] > 0.1 && far < least) { least = far; k = i; } }
    if (k < 0) return false; way.splice(0, Math.min(k, way.length - 1)); return true;
  }
  /** Where he was put in the last step, and how long somebody or something has kept him from getting there. */
  private readonly was = new Vector3(NaN); private held = 0;
  /** Goes on by a step. False when he is through, or cannot go on: then he walks as he always does. */
  step(dt: number): boolean {
    const { door, p } = this; this.t += dt; if ((this.all += dt) > 7 || !p.fit || door.locked || (door.hand && door.hand !== p)) { this.stop(); return false; }
    if (Math.hypot(p.position.x - this.was.x, p.position.z - this.was.z) > 0.004) { [this.y, this.s] = this.at(p.position); if ((this.held += dt) > 0.7) { this.stop(); return false; } } else this.held = Math.max(0, this.held - dt * 0.5); // he is where he is: whoever only went on in his mind came through the wall in the end, at ten metres a second
    if (this.stage === 'comes') {
      const [y, s] = this.start, far = Math.hypot(y - this.y, s - this.s); if (door.angle > 48) { this.stop(); return false; } // somebody else has opened it meanwhile
      this.v += clamp(Math.min(this.pace, 0.42 + far * 1.7) - this.v, -3 * dt, 2 * dt); const left = this.walk(y, s, this.v, dt); this.face(this.pulls && far < 0.5 ? this.ahead + (this.knobSide()) * 14 : far > 0.7 ? this.toward(y, s) : this.ahead, dt); if (!this.hand && far < 0.42) this.hand = this.take(this.pulls ? this.hinge : this.lock, clamp(far / 0.7 + 0.18, 0.3, 0.6)); this.put(dt); if (!this.look && far < 1.1) { this.look = true; p.glanceAt(door.grip(p.position, { at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), shape: 'knob' }).at.clone(), 0.9); }
      if (left < 0.03 && this.hand?.there) { this.stage = 'takes'; this.t = 0; door.noise('take'); } return true;
    }
    if (this.stage === 'takes') { this.face(this.pulls ? this.ahead + this.knobSide() * 14 : this.ahead, dt); this.put(dt); if (this.t < 0.13) return true; door.hand = p; door.noise('open'); this.stage = 'opens'; this.t = 0; this.v = 0; this.turning = 0; return true; }
    if (this.stage === 'opens') {
      const most = door.max, want = this.pulls ? Math.min(84, most) : Math.min(90, most); this.turning += clamp((want - this.deg) * 4.2 - this.turning, -520 * dt, 300 * dt); this.turning = Math.min(this.turning, this.pulls ? 118 : 128); this.deg = Math.min(want, this.deg + Math.max(0, this.turning) * dt); door.amount = this.deg / most; this.hand?.stands(p.position);
      if (this.pulls) { // out of its way as it comes round; then he goes
        const a = this.deg * RAD, tip = [this.w * Math.cos(a), -this.w * Math.sin(a)] as const, over = this.y < this.w * 1.02, off = over ? -this.s * Math.cos(a) - this.y * Math.sin(a) : Math.hypot(this.y - tip[0], this.s - tip[1]); if (over ? off < BODY + 0.1 && this.y * Math.cos(a) - this.s * Math.sin(a) < this.w + 0.1 : off < BODY + 0.06) { this.s -= 0.75 * dt; this.y += 0.25 * dt; }
        this.face(this.ahead + this.knobSide() * (14 + this.deg * 0.2), dt); this.put(dt); if (this.deg < want - 30) return true; if (this.hand && !this.shuts) this.hand.want = 0; else if (this.hand) this.hand.want = 0; door.coast(want, 0.45); this.stage = 'goes'; this.t = 0; return true;
      }
      this.v = Math.min(this.pace, this.v + 2.1 * dt); const s = this.s + this.v * dt, y = this.y + (this.w * 0.5 + 0.06 - this.y) * Math.min(1, 4 * dt); if (this.clear(y, s) <= this.deg - 3 || this.deg >= want - 1) { this.s = s; this.y = y; } else this.v = Math.max(0.12, this.v * 0.9); this.face(this.ahead, dt); this.put(dt);
      if (this.hand?.want && (this.s > 0.2 || this.deg > want - 8 || this.hand.lacks > 0.12 || (this.deg > 14 && this.away > 0.58) /* a push, and it swings on by itself: nobody bows after a knob */)) { this.hand.want = 0; door.coast(want, clamp((want - this.deg) / 90, 0.2, 0.6)); this.stage = 'goes'; this.t = 0; } return true;
    }
    if (this.stage === 'goes') {
      this.v = Math.min(this.pace, this.v + 2.4 * dt); if (!this.pulls && door.hand === null) { this.deg = door.angle; if (this.clear(this.y, this.s + this.v * dt) > this.deg - 2 && this.deg < door.max - 4) this.v *= 0.85; }
      const far = this.pulls ? (this.s < -0.12 ? this.walk(this.w * 0.5 + 0.12, -0.02, this.v, dt) : this.walk(this.w * 0.5, 0.9, this.v, dt)) : this.shuts ? this.round(dt) : this.walk(this.w * 0.5, 0.9, this.v, dt); this.face(this.pulls && this.s < -0.12 ? this.toward(this.w * 0.5 + 0.1, 0.25) : this.ahead, dt, 240);
      if (this.pulls && this.shuts) { // the other hand takes the inner knob in passing and draws the leaf after him
        if (!this.second && this.s > -0.5) { this.second = this.take(this.hinge, 0.34); this.second.help = 0.2; /* behind him: the arm goes back for it, not the whole man */ this.second.stands(this.world(this.w * 0.5, 0.4, new Vector3())); } const h = this.second; if (h) { h.stands(this.world(this.w * 0.5, 0.6, new Vector3())); if (h.there && door.hand !== p && h.want) { door.hand = p; this.deg = door.angle; this.from = this.s; } if (door.hand === p) { const to = clamp((this.s - this.from) / (0.46 - this.from), 0, 1); this.deg = Math.min(this.deg, (1 - to * to * (3 - 2 * to)) * 84); door.amount = this.deg / door.max; this.v = Math.min(this.v, 0.75); if (this.deg < 44) { door.noise('close'); door.coast(0, 0.42); h.want = 0; } /* the last of it it does by itself: his arm is not that long behind him */ } }
      }
      this.put(dt); if (this.pulls ? this.s < (this.shuts ? 0.66 : 0.5) : this.shuts ? far > 0.03 : this.s < 0.5) return true; if (this.pulls || !this.shuts) { this.end(); return false; } this.stage = 'turns'; this.t = 0; this.v = 0; return true;
    }
    if (this.stage === 'turns') { // round to the leaf that stands open beside him: the knob that will be on his side of it, and the hand that will be on the side of the lock
      const off = this.face(this.knob, dt, 260), [y, s] = this.behind(90); this.walk(y, s, 0.7, dt); this.put(dt); if (!this.second && off < 60) { this.second = this.take(this.outer ? this.hinge : this.lock, 0.4); if (this.outer) this.second.face = 1; } if (!this.second?.there || off > 25) return true; door.hand = p; this.deg = door.angle; this.stage = 'shuts'; this.t = 0; this.turning = 0; return true;
    }
    // Pushes it home, and steps after it as the knob gets further away.
    this.turning = Math.min(150, this.turning + 420 * dt); this.deg = Math.max(0, this.deg - this.turning * dt); door.amount = this.deg / door.max; if (this.outer || this.deg < 52) { const [y, s] = this.behind(this.deg); this.walk(y, s, this.outer ? 1.15 : 0.75, dt); } this.face(this.knob, dt, 220); this.put(dt); if (this.deg > 0) return true; door.noise('close'); door.hand = null; if (this.second) this.second.want = 0; this.end(); return false;
  }
  /** Past the end of the open leaf, and then round it; says how far it still is. */
  private round(dt: number): number { const [y, s] = this.behind(90), w = this.w; if (this.outer && this.s < w + 0.04 && this.y > 0.3) return this.walk(w * 0.5, w + 0.14, this.v, dt) + 0.5; return this.walk(y, s, Math.min(this.v, 0.9), dt); }
  private knobSide(): number { return this.lock === 'right' ? -1 : 1; }
  private toward(y: number, s: number): number { const q = this.world(y, s, tmp), p = this.p.position; return Math.hypot(q.x - p.x, q.z - p.z) < 0.05 ? this.p.heading : Math.atan2(q.x - p.x, -(q.z - p.z)) / RAD; }
  private end(): void { for (const h of [this.hand, this.second]) if (h) h.want = 0; }
  /** Lets go of everything, wherever he is. */
  stop(): void { this.end(); if (this.door.hand === this.p) { if (this.deg > 8) this.door.coast(this.deg, 0.1); this.door.hand = null; } }
}
