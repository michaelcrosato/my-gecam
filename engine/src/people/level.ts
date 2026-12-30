import type { Body, Worker } from './body.ts';
import { swing } from './keys.ts';
import { axisOf, J } from './rig.ts';

type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const, at = new Float64Array(3), turn = new Float64Array(4), none = new Float64Array(3), a3 = new Float64Array(3), way = new Float64Array(3);
/** Hips of those on whom heights and distances in a record were measured, metres. */
const MEASURED = 0.895;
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
    if (this.top) { for (const z of [0.34, 0.44, 0.54, 0.66]) for (const x of [-0.22, 0, 0.22]) { const y = this.feels.ground(here.x + s * z + c * x, here.z + c * z - s * x, here.y + this.was + 0.3); if (y !== null && y - here.y > 0.35 && Math.abs(y - here.y - this.was) < 0.42) seen.push(y - here.y); } seen.sort((p, q) => p - q); if (seen.length > 2) this.up = seen[seen.length >> 1]! - this.was; } // the height that most of it has: a lamp or a pile of books on it does not count
    if (this.front) { seen.length = 0; const far = this.front * this.size; for (const y of [0.95, 1.25, 1.5]) for (const x of [-0.2, 0.05, 0.25]) { const d = this.feels.ahead(here.x + c * x, here.y + y * this.size, here.z - s * x, s, c, far + 0.6); if (d !== null && Math.abs(d - far) < 0.5) seen.push(d); } seen.sort((p, q) => p - q); if (seen.length > 2) this.on = seen[seen.length >> 1]! - far; }
  }
  busy(): boolean { return false; }
  /** By how much this hand goes along, person's space: into `way`. */
  private along(b: Body, s: Side): boolean {
    const { Q, P } = b.sk, j = J[s + 'Hand']!; axisOf(Q, j * 4, s === 'left' ? 0.085 : -0.085, -0.03, 0, a3); way[0] = way[1] = way[2] = 0;
    if (this.up) { const over = P[j * 3 + 1]! + a3[1]! - this.was / b.scale[1], k = 1 - swing((over - 0.1) / 0.3); way[1] = (this.up / b.scale[1]) * k; }
    if (this.on) { // how far this palm still is from it, in the room: he may have stepped or turned
      const r = b.root, y = r.rotation.y, c = Math.cos(y), n = Math.sin(y), f = this.from, x = (P[j * 3]! + a3[0]!) * b.scale[0], z = (P[j * 3 + 2]! + a3[2]!) * b.scale[0], gone = (r.position.x + x * c + z * n - f.x) * f.s + (r.position.z - x * n + z * c - f.z) * f.c, k = swing((gone - this.front * this.size + 0.45) / 0.33) * this.on; way[0] += (f.s * c - f.c * n) * k; way[2] += (f.s * n + f.c * c) * k;
    }
    for (let i = 0; i < 3; i++) at[i] = P[j * 3 + i]! + way[i]! * this.w; for (let i = 0; i < 4; i++) turn[i] = Q[j * 4 + i]!; return Math.abs(way[0]!) + Math.abs(way[1]!) + Math.abs(way[2]!) > 0.002;
  }
  /** Something further off than in the recording: the trunk goes after a hand that does not get there. */
  lean(b: Body): void { if (this.on > 0.02 && this.w > 0.01) for (const s of SIDES) if (this.along(b, s)) { const far = Math.min(0.25, b.short(s, at, way)); if (far > 0) b.follow(s, way, far * this.w); } }
  hands(b: Body): void { if ((this.up || this.on) && this.w > 0.003) for (const s of SIDES) if (this.along(b, s)) b.put(s, at, turn, none, 0, 1); }
}
