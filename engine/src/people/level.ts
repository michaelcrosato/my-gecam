import type { Body, Worker } from './body.ts';
import { swing } from './keys.ts';
import { axisOf, J } from './rig.ts';

type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const, at = new Float64Array(3), turn = new Float64Array(4), none = new Float64Array(3), a3 = new Float64Array(3), way = new Float64Array(3), added = new Float64Array(3);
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
/** What this worker asks of the world: how high it is there, looked at from so far up (null: nothing), and how far it is to something that stands in the way. */
export interface Feels { ground(x: number, z: number, from: number): number | null; ahead(x: number, y: number, z: number, dx: number, dz: number, far: number): number | null }
/**
 * Hands that work on a table, a counter, a bench (`top`), or on something that stands before him: a door, a pane, a wall (`front`). In the recording it was so high, or so far, here it is where it is: while the hands are near it they go up or down,
 * back or forward with it, and what they do well away from it (a fork to the mouth, a hand at the chin) stays as it was. Measured once, when the movement begins: a board or a bowl on the table must not lift the hand that passes over it.
 */
export class OverTop implements Worker {
  private readonly body: Body; private readonly top: number; private readonly front: number; private readonly feels: Feels; private up: number | null = null; private on = 0; private w = 0; /** 0: the movement is over, the hands go back to where they are without it. */ want = 1;
  /** Where he stood when it began, and which way he looked: what is before him does not turn with him. */ private readonly from = { x: 0, z: 0, s: 0, c: 1 };
  constructor(body: Body, top: number, front: number, feels: Feels) { this.body = body; this.top = top; this.front = front; this.feels = feels; }
  /** As big as he is against those it was measured on. */
  private get size(): number { return (this.body.proto.hip / MEASURED) * this.body.scale[1]; }
  /** How high it was on this body, over the floor he stands on: somebody on a high seat had a high table. */
  private get was(): number { return this.top * this.size + this.body.seat; }
  step(dt: number): boolean { if (this.up === null) this.measure(); this.w = Math.min(1, Math.max(0, this.w + (this.want ? dt : -dt) / 0.35)); return this.want > 0 || this.w > 0; }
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
  private wipes(b: Body, s: Side, dt: number): void {
    const { P, Q } = b.sk, j = J[s + 'Hand']!, k = s === 'left' ? 1 : -1; axisOf(Q, j * 4, k * 0.085, -0.03, 0, a3); let d = this.ahead(b, P[j * 3]! + a3[0]!, P[j * 3 + 2]! + a3[2]!); const palm = d; if (this.pane! - palm > 0.17) { this.walls[s].rest(); return; }
    for (const f of ['IndexDistal', 'MiddleDistal', 'LittleDistal']) { const i = J[s + f]!; axisOf(Q, i * 4, k * 0.018, -0.006, 0, a3); d = Math.max(d, this.ahead(b, P[i * 3]! + a3[0]!, P[i * 3 + 2]! + a3[2]!)); }
    const by = -this.walls[s].next(-d, 0.004 - this.pane!, dt, 0.3) * swing((0.17 - (this.pane! - palm)) / 0.06) * this.w; if (Math.abs(by) < 0.001) return; const [x, z] = this.onward(b, by); at[0] = P[j * 3]! + x; at[1] = P[j * 3 + 1]!; at[2] = P[j * 3 + 2]! + z; for (let i = 0; i < 4; i++) turn[i] = Q[j * 4 + i]!; b.put(s, at, turn, none, 0, 1);
  }
  /** Bare hands lie on it with what of them is lowest, or foremost: heel, palm or fingertips. */
  private lies(b: Body, s: Side, dt: number): void {
    if (b.held[s]) return; if (this.pane !== null) this.wipes(b, s, dt); const t = this.table; if (t === null) return; const { P, Q } = b.sk, j = J[s + 'Hand']!, k = s === 'left' ? 1 : -1; axisOf(Q, j * 4, k * 0.085, -0.03, 0, a3); const palm = P[j * 3 + 1]! + a3[1]!; if (palm - t > 0.11) { this.meets[s].rest(); return; }
    let y = Math.min(palm, P[j * 3 + 1]! - 0.028); for (const f of ['IndexDistal', 'MiddleDistal', 'LittleDistal']) { const i = J[s + f]!; axisOf(Q, i * 4, k * 0.018, -0.006, 0, a3); y = Math.min(y, P[i * 3 + 1]! + a3[1]!); } const by = this.meets[s].next(y, t + 0.004, dt) * swing((0.11 - (palm - t)) / 0.05) * this.w; if (Math.abs(by) < 0.001) return;
    for (let i = 0; i < 3; i++) at[i] = P[j * 3 + i]! + (i === 1 ? by : 0); for (let i = 0; i < 4; i++) turn[i] = Q[j * 4 + i]!; b.put(s, at, turn, none, 0, 1);
  }
  /** Where the wrists were, and how turned, before the trunk leant after them: whoever bends over a table takes his hands along, but the table stays where it is. */
  private readonly first = { left: new Float64Array(7), right: new Float64Array(7) };
  private keeps(b: Body): void { for (const s of SIDES) { const j = J[s + 'Hand']!, f = this.first[s]; for (let i = 0; i < 3; i++) f[i] = b.sk.P[j * 3 + i]!; for (let i = 0; i < 4; i++) f[3 + i] = b.sk.Q[j * 4 + i]!; } }
  /** What it adds to this hand now, person's space; null: nothing. */
  shift(b: Body, s: Side): Float64Array | null { if (!(this.up || this.on) || this.w < 0.003 || !this.along(b, s)) return null; for (let i = 0; i < 3; i++) added[i] = way[i]! * this.w; return added; }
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
  lean(b: Body): void { this.keeps(b); if ((this.on > 0.02 || this.up) && this.w > 0.01) for (const s of SIDES) if (this.along(b, s)) b.stoop(s, at, 0.25, this.w); }
  /** How far each hand is where the recording has it, 0 to 1: whoever began with one hand on the other arm, or leans after one of them, takes the other one there and back in a quarter of a second, not in one picture. */
  private readonly came = { left: 0, right: 0 };
  hands(b: Body, dt = 1 / 60): void { if (this.w > 0.003) for (const s of SIDES) { if (this.up || this.on) { const goes = this.along(b, s), c = (this.came[s] = Math.min(1, Math.max(0, this.came[s] + (goes ? dt : -dt) / 0.25))); if (c > 0.003) b.put(s, at, turn, none, 0, swing(c)); } this.lies(b, s, dt); } }
}
