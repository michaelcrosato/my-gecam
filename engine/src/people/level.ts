import type { Body, Worker } from './body.ts';
import { swing, tiltHips } from './keys.ts';
import type { Keys } from './moves/kinds.ts';
import { axisOf, J } from './rig.ts';
import { HAND, laid, lay } from './touch.ts';

type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const, at = new Float64Array(3), turn = new Float64Array(4), none = new Float64Array(3), a3 = new Float64Array(3), way = new Float64Array(3), added = new Float64Array(3), lap = laid();
/** Hips of those on whom heights and distances in a record were measured, metres. */
const MEASURED = 0.895;
/**
 * The lowest points of a movement lie on the table, whoever plays it: arms and backs differ by more than a knife is high. What would go into the wood is lifted at once, what stays above it all the time comes down by and by.
 */
export class Meets {
  private low: number | null = null; private by = 0;
  /** What to add to a height so that its lowest points are at `want`; `every`: seconds in which it comes down again, the strokes of a knife are quick. Without `dt`: as it is now. */
  next(y: number, want: number, dt = 0, every = 1): number {
    if (dt) { this.low = this.low === null ? y : Math.min(y, this.low + (dt * 0.035) / every); const d = Math.max(-0.17, Math.min(0.17, want - this.low)), most = dt * Math.min(0.6, 0.2 / every); this.by += Math.max(-most, Math.min(most, d - this.by)); }
    return this.by + Math.max(0, want - y - this.by);
  }
  rest(): void { this.low = null; this.by = 0; }
}
/**
 * Whoever reaches for something that is lower or further off than his arm is long bends down to it: a little in the back, more in the hips, his seat going back over his heels. How far is worked out from where shoulder, hips and hand are, for every body anew;
 * he sets about it while the hand is on its way, and comes up again with it. On a seat only the back bends.
 */
/** How briskly he goes down to it: he sets off gently and does not go too far. */
const SPRING = 13;
export class Stoop {
  /** Radians, from the hips up. */ private now = 0; private goal = 0; private speed = 0; private stood = 1; 
  /** This hand is wanted there (the wrist, person's space), by `w`. For the trunk that has just been posed. */
  ask(b: Body, s: Side, to: ArrayLike<number>, w: number): void {
    if (w < 0.01) return; const P = b.sk.P, u = J[s + 'UpperArm']! * 3, e = J[s + 'LowerArm']! * 3, h = J[s + 'Hand']! * 3, z = b.proto.hip, long = (Math.hypot(P[u]! - P[e]!, P[u + 1]! - P[e + 1]!, P[u + 2]! - P[e + 2]!) + Math.hypot(P[h]! - P[e]!, P[h + 1]! - P[e + 1]!, P[h + 2]! - P[e + 2]!)) * 0.96, y0 = P[u + 1]! - P[1]!, z0 = P[u + 2]! - P[2]!, dx = to[0]! - P[u]!;
    const short = (a: number): number => { const by = a - this.now, c = Math.cos(by), n = Math.sin(by), back = (Math.sin(a) - Math.sin(this.now)) * 0.2 * z * this.stood; return Math.hypot(dx, to[1]! - P[1]! - (y0 * c - z0 * n), to[2]! - P[2]! + back - (y0 * n + z0 * c)) - long; };
    let a = 0, least = Math.max(0, short(0)); if (least > 0) { for (let q = 0.05; q < 1.05; q += 0.05) { const d = short(q), cost = Math.max(0, d) + q * 0.24; if (cost < least) { least = cost; a = q; } if (d <= 0) break; } /* nobody bows deeply for a handle that is far off to his side */ if (a > 0 && short(a) <= 0) for (let q = 0, lo = a - 0.05; q < 6; q++) { const m = (lo + a) / 2; if (short(m) > 0) lo = m; else a = m; } }
    this.goal = Math.max(this.goal, a * Math.min(1, w * 2)); // a little before the hand
  }
  /** Once in every step, before anybody asks. */
  step(dt: number): void { const t = Math.min(dt, 0.05); this.speed += ((this.goal - this.now) * SPRING * SPRING - this.speed * 2 * SPRING) * t; this.now = Math.max(0, this.now + this.speed * t); if (this.now < 1e-3 && this.goal < 1e-3) this.now = this.speed = 0; this.goal = 0; }
  /** Upright at once. */ rises(): void { this.now = this.goal = this.speed = 0; }
  /** Radians that he bows, back and hips together. */ get angle(): number { return this.now; }
  /** Degrees that are left for the back. */ get trunk(): number { return (this.now - this.tilt) / (Math.PI / 180); }
  private get tilt(): number { return Math.max(0, this.now - 0.1) * 0.62 * this.stood; }
  pelvis(b: Body): void { const stood = b.sitting ? 0 : Math.max(0, Math.min(1, 1 - Math.hypot(b.forward, b.sideways) * 4)) * Math.max(0, Math.min(1, (b.sk.P[1]! / b.proto.hip - 0.6) / 0.2)); this.stood += (stood - this.stood) * 0.15; const y = b.sk.P[1]!, z = b.sk.P[2]!; if (this.now > 0.002 && this.stood > 0.01) tiltHips(b, this.tilt, Math.sin(this.now) * 0.2 * b.proto.hip * this.stood, 0); this.sunk = y - b.sk.P[1]!; this.back = z - b.sk.P[2]!; }
  /** How far the hips have gone down and back for it, metres. */ private sunk = 0; private back = 0;
  /** Where a wrist (place and turn, seven numbers) would be if he did not bow. Whoever bows takes his hands along; the wall and the table they belong to stay where they are. */
  straight(b: Body, f: Float64Array): void { const a = this.now; if (a < 0.002) return; const P = b.sk.P, c = Math.cos(a), n = Math.sin(a), y = f[1]! - P[1]!, z = f[2]! - P[2]!; f[1] = P[1]! + this.sunk + y * c + z * n; f[2] = P[2]! + this.back + z * c - y * n; const q = Math.cos(a / 2), x = -Math.sin(a / 2), [t0, t1, t2, t3] = [f[3]!, f[4]!, f[5]!, f[6]!]; f[3] = q * t0 + x * t3; f[4] = q * t1 - x * t2; f[5] = q * t2 + x * t1; f[6] = q * t3 - x * t0; }
}
/** Somebody on a seat, in a movement recorded on his feet: where an arm hung down beside him it would hang into the chair now. That hand lies on his thigh meanwhile. */
export class OnLap implements Worker {
  /** How much of each hand lies there: it comes and goes in a sixth of a second, whatever lifts it. */ private readonly lies = { left: 0, right: 0 };
  private readonly layer: { readonly w: number; readonly to: number }; constructor(layer: { readonly w: number; readonly to: number }) { this.layer = layer; }
  step(): boolean { return this.layer.to > 0 || this.layer.w > 0.003; }
  busy(): boolean { return false; }
  hands(b: Body, dt = 1 / 60): void {
    const { P, Q } = b.sk; for (const s of SIDES) { if (b.held[s]) { this.lies[s] = 0; continue; } const j = J[s + 'Hand']!, k = s === 'left' ? 1 : -1; axisOf(Q, j * 4, k * 0.085, -0.03, 0, a3); const goal = swing((0.05 - (P[j * 3 + 1]! + a3[1]! - P[J.hips * 3 + 1]!)) / 0.1) * this.layer.w, w = (this.lies[s] += Math.max(-dt * 6, Math.min(dt * 6, goal - this.lies[s]))); if (w < 0.003 || !lay(b, s, 'thigh', 'rest', undefined, lap)) continue; b.put(s, lap.at, lap.turn, lap.elbow, 0.5, w); b.curl(s, HAND.rest[2], w); }
  }
}
/** What this worker asks of the world: how high it is there, looked at from so far up (null: nothing), and how far it is to something that stands in the way. */
export interface Feels { ground(x: number, z: number, from: number): number | null; ahead(x: number, y: number, z: number, dx: number, dz: number, far: number): number | null }
/**
 * Hands that work on a table, a counter, a bench (`top`), or on something that stands before him: a door, a pane, a wall (`front`). In the recording it was so high, or so far, here it is where it is: while the hands are near it they go up or down,
 * back or forward with it, and what they do well away from it (a fork to the mouth, a hand at the chin) stays as it was. Measured once, when the movement begins: a board or a bowl on the table must not lift the hand that passes over it.
 */
export class OverTop implements Worker {
  private readonly body: Body; private readonly top: number; private readonly front: number; private readonly feels: Feels; private up: number | null = null; private on = 0; private w = 0; /** 0: the movement is over, the hands go back to where they are without it. */ want = 1;
  /** Where he stood when it began, and which way he looked: what is before him does not turn with him. */ private readonly from = { x: 0, z: 0, s: 0, c: 1 };
  private readonly keys: Keys | null;
  constructor(body: Body, top: number, front: number, feels: Feels, keys: Keys | null = null) { this.keys = keys; this.body = body; this.top = top; this.front = front; this.feels = feels; }
  /** As big as he is against those it was measured on. */
  private get size(): number { return (this.body.proto.hip / MEASURED) * this.body.scale[1]; }
  /** How high it was on this body, over the floor he stands on: somebody on a high seat had a high table. */
  private get was(): number { return this.top * this.size + this.body.seat; }
  step(dt: number): boolean { if (this.up === null) this.measure(); this.w = Math.min(1, Math.max(0, this.w + (this.want ? dt : -dt) / 0.35)); return this.want > 0 || this.w > 0; }
  /** The table he sits down at is so high, over the floor he stands on, and begins so far before his hips: it need not be looked for. */
  knows(high: number, edge: number): void { this.high = high; this.up = high - this.was; this.edge = Math.max(0.1, edge - 0.04); }
  /** Nearer to him than this there is no table yet: a hand in his lap has nothing to do with it. */ private edge = 0.1; private readonly lain = { left: 0, right: 0 };
  private measure(): void {
    const r = this.body.root, a = r.rotation.y, s = Math.sin(a), c = Math.cos(a), here = r.position, seen: number[] = [], f = this.from; f.x = here.x; f.z = here.z; f.s = s; f.c = c; this.up = 0;
    if (this.top) { for (const z of [0.34, 0.44, 0.54, 0.66]) for (const x of [-0.22, 0, 0.22]) { const y = this.feels.ground(here.x + s * z + c * x, here.z + c * z - s * x, here.y + this.was + 0.3); if (y !== null && y - here.y > 0.35 && Math.abs(y - here.y - this.was) < 0.42) seen.push(y - here.y); } seen.sort((p, q) => p - q); if (seen.length > 2) { this.high = seen[seen.length >> 1]!; this.up = this.high - this.was; } } // the height that most of it has: a lamp or a pile of books on it does not count
    if (this.front) { seen.length = 0; const far = this.front * this.size; for (const y of [0.95, 1.25, 1.5]) for (const x of [-0.2, 0.05, 0.25]) { const d = this.feels.ahead(here.x + c * x, here.y + y * this.size, here.z - s * x, s, c, far + 0.6); if (d !== null && Math.abs(d - far) < 0.5) seen.push(d); } seen.sort((p, q) => p - q); if (seen.length > 2) { this.pane = seen[seen.length >> 1]!; this.on = this.pane - far; } }
  }
  busy(): boolean { return false; }
  private high: number | null = null; private readonly meets = { left: new Meets(), right: new Meets() }; private readonly walls = { left: new Meets(), right: new Meets() };
  /** How far before him it is, from where he stood when it began, metres; null: there is nothing. */ pane: number | null = null;
  /** How far before that place a point of his own space is by now. */
  ahead(b: Body, x: number, z: number): number { const r = b.root, y = r.rotation.y, c = Math.cos(y), n = Math.sin(y), f = this.from; x *= b.scale[0]; z *= b.scale[0]; return (r.position.x + x * c + z * n - f.x) * f.s + (r.position.z - x * n + z * c - f.z) * f.c; }
  /** So many metres straight towards it, in his own space: [x, z]. */
  onward(b: Body, far: number): readonly [number, number] { const y = b.root.rotation.y, c = Math.cos(y), n = Math.sin(y), f = this.from; far /= b.scale[0]; return [(f.s * c - f.c * n) * far, (f.s * n + f.c * c) * far]; }
  /** How high the table is that is there, over the floor he stands on, person's space; null: there is none, he does it in the air. */
  get table(): number | null { return this.high === null ? null : this.high / this.body.scale[1]; }
  private readonly wiped = { left: 0, right: 0 };
  private wipes(b: Body, s: Side, dt: number): void {
    const { P, Q } = b.sk, j = J[s + 'Hand']!, k = s === 'left' ? 1 : -1; axisOf(Q, j * 4, k * 0.085, -0.03, 0, a3); let d = this.ahead(b, P[j * 3]! + a3[0]!, P[j * 3 + 2]! + a3[2]!); const palm = d;
    for (const f of ['IndexDistal', 'MiddleDistal', 'LittleDistal']) { const i = J[s + f]!; axisOf(Q, i * 4, k * 0.018, -0.006, 0, a3); d = Math.max(d, this.ahead(b, P[i * 3]! + a3[0]!, P[i * 3 + 2]! + a3[2]!)); }
    let by = 0; if (this.pane! - palm > 0.17) this.walls[s].rest(); else by = -this.walls[s].next(-d, 0.004 - this.pane!, dt, 0.3) * swing((0.17 - (this.pane! - palm)) / 0.06) * this.w;
    const was = this.wiped[s]; if (Math.abs(by) < Math.abs(was)) by = was + Math.max(-dt * 0.9, Math.min(dt * 0.9, by - was)); this.wiped[s] = by; /* a fist that has knocked and is drawn back comes away from it softly */ if (Math.abs(by) < 0.001) return; const [x, z] = this.onward(b, by); at[0] = P[j * 3]! + x; at[1] = P[j * 3 + 1]!; at[2] = P[j * 3 + 2]! + z; for (let i = 0; i < 4; i++) turn[i] = Q[j * 4 + i]!; b.put(s, at, turn, none, 0, 1);
  }
  /** Bare hands lie on it with what of them is lowest, or foremost: heel, palm or fingertips. */
  private lies(b: Body, s: Side, dt: number): void {
    const full = !!b.held[s]; /* what is in it lies there now, not the hand */ if (full && Math.abs(this.lain[s]) < 0.001) return; if (this.pane !== null && !full) this.wipes(b, s, dt); const t = this.table; if (t === null) return; const { P, Q } = b.sk, j = J[s + 'Hand']!, k = s === 'left' ? 1 : -1; axisOf(Q, j * 4, k * 0.085, -0.03, 0, a3); const palm = P[j * 3 + 1]! + a3[1]!; let by = 0; if (full || palm - t > 0.11) this.meets[s].rest();
    else { let y = Math.min(palm, P[j * 3 + 1]! - 0.028); for (const f of ['IndexDistal', 'MiddleDistal', 'LittleDistal']) { const i = J[s + f]!; axisOf(Q, i * 4, k * 0.018, -0.006, 0, a3); y = Math.min(y, P[i * 3 + 1]! + a3[1]!); } by = this.meets[s].next(y, t + 0.004, dt) * swing((0.11 - (palm - t)) / 0.05) * swing((P[j * 3 + 2]! + a3[2]! - P[2]! - this.edge) / 0.1) /* not the hand that hangs beside him */ * this.w; }
    const was = this.lain[s], most = dt * (Math.abs(by) < Math.abs(was) ? 1.4 : 2.4); by = was + Math.max(-most, Math.min(most, by - was)); this.lain[s] = by; /* a hand that is drawn back off the table, or comes up to it out of his lap, does so softly */ if (Math.abs(by) < 0.001) return;
    for (let i = 0; i < 3; i++) at[i] = P[j * 3 + i]! + (i === 1 ? by : 0); for (let i = 0; i < 4; i++) turn[i] = Q[j * 4 + i]!; b.put(s, at, turn, none, 0, 1);
  }
  /** Where the wrists were, and how turned, before the trunk leant after them: whoever bends over a table takes his hands along, but the table stays where it is. */
  private readonly first = { left: new Float64Array(7), right: new Float64Array(7) };
  private keeps(b: Body, only?: Side): void { for (const s of SIDES) { if (only && s !== only) continue; const j = J[s + 'Hand']!, f = this.first[s]; for (let i = 0; i < 3; i++) f[i] = b.sk.P[j * 3 + i]!; for (let i = 0; i < 4; i++) f[3 + i] = b.sk.Q[j * 4 + i]!; if (!only) b.bow.straight(b, f); } }
  /** As long as the hand is still on its way out of where it lay at rest (stance.ts), it is taken from there. */
  private rests(b: Body, s: Side): void { const k = b.stance.free[s] * swing(b.stance.w); if (k < 0.01) return; const f = this.first[s], j = J[s + 'Hand']!, { P, Q } = b.sk; let d = 0; for (let i = 0; i < 4; i++) d += f[3 + i]! * Q[j * 4 + i]!; for (let i = 0; i < 3; i++) f[i] = f[i]! + (P[j * 3 + i]! - f[i]!) * k; let l = 0; for (let i = 0; i < 4; i++) { f[3 + i] = f[3 + i]! * (1 - k) + (d < 0 ? -1 : 1) * Q[j * 4 + i]! * k; l += f[3 + i]! ** 2; } l = Math.sqrt(l) || 1; for (let i = 0; i < 4; i++) f[3 + i] = f[3 + i]! / l; }
  /** What it adds to this hand now, person's space; null: nothing. */
  shift(b: Body, s: Side): Float64Array | null { if (!(this.up || this.on) || this.w < 0.003 || !this.along(b, s)) return null; for (let i = 0; i < 3; i++) added[i] = way[i]! * this.w; return added; }
  /** The place with all of it; how much that counts is said when the hand is put there. */
  private whole(s: Side): true { const f = this.first[s]; for (let i = 0; i < 3; i++) at[i] = f[i]! + way[i]!; return true; }
  /** By how much this hand goes along, person's space: into `way`. */
  private along(b: Body, s: Side): boolean {
    const P = this.first[s]; for (let i = 0; i < 4; i++) turn[i] = P[3 + i]!; axisOf(turn, 0, s === 'left' ? 0.085 : -0.085, -0.03, 0, a3); way[0] = way[1] = way[2] = 0;
    if (this.up) { const over = P[1]! + a3[1]! - this.was / b.scale[1], k = (1 - swing((over - 0.1) / 0.3)) * swing((over + 0.26) / 0.16); way[1] = (this.up / b.scale[1]) * k; } // a hand that hangs beside him has nothing to do with it either
    if (this.on) { // how far this palm still is from it, in the room: he may have stepped or turned
      const r = b.root, y = r.rotation.y, c = Math.cos(y), n = Math.sin(y), f = this.from, x = (P[0]! + a3[0]!) * b.scale[0], z = (P[2]! + a3[2]!) * b.scale[0], gone = (r.position.x + x * c + z * n - f.x) * f.s + (r.position.z - x * n + z * c - f.z) * f.c, k = swing((gone - this.front * this.size + 0.45) / 0.33) * this.on; way[0] += (f.s * c - f.c * n) * k; way[2] += (f.s * n + f.c * c) * k;
    }
    for (let i = 0; i < 3; i++) at[i] = P[i]! + way[i]! * this.w; return Math.abs(way[0]!) + Math.abs(way[1]!) + Math.abs(way[2]!) > 0.002;
  }
  /** Something further off than in the recording, or lower: the trunk goes after a hand that does not get there. */
  lean(b: Body, dt = 1 / 60): void {
    this.keeps(b); if (this.on <= 0.02 && !this.up) return;
    for (const s of SIDES) { // what a thing in the hand needs is seen to in inhand.ts; and a hand that has just lost it does not begin now
      const goes = !this.keys?.[s] && !b.held[s] && this.w > 0.01 && this.along(b, s), goal = goes ? this.w * Math.max(this.on ? 1 : 0, swing((0.2 - Math.abs(at[1]! - (this.table ?? 9))) / 0.1)) : 0, was = this.asks[s], a = (this.asks[s] = was + Math.max(-dt * 4, Math.min(this.want ? dt * 4 : 0, goal - was))); if (goes && a > 0.01) b.stoop(s, at, 0.3, swing(a));
    }
  }
  private readonly asks = { left: 0, right: 0 };
  /** How far each hand is where the recording has it, 0 to 1: whoever began with one hand on the other arm, or leans after one of them, takes the other one there and back in a quarter of a second, not in one picture. */
  private readonly came = { left: 0, right: 0 };
  hands(b: Body, dt = 1 / 60): void { if (this.w > 0.003) for (const s of SIDES) { if (this.keys?.[s]) this.keeps(b, s); /* a gesture has brought it there only now */ else this.rests(b, s); if (this.up || this.on) { const goes = this.along(b, s) && this.whole(s), c = (this.came[s] = Math.min(1, Math.max(0, this.came[s] + (goes ? dt : -dt) / 0.25))); if (c > 0.003) b.put(s, at, turn, none, 0, swing(c) * swing(this.w)); } this.lies(b, s, dt); } }
}
