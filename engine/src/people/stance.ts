import type { Mood } from '../contract.ts';
import type { Random } from '../core/random.ts';
import type { Clip } from './clips.ts';
import type { Prototype } from './load.ts';
import { axisOf, euler, J, JOINTS, N, qmul, type Skeleton80 } from './rig.ts';
import { turned } from './touch.ts';

/** What one does with the hands while standing. In all of them left and right are swapped by chance. */
export type Arms = 'hang' | 'pocket' | 'pockets' | 'belt' | 'belts' | 'hip' | 'hips' | 'folded' | 'front' | 'back' | 'arm';
/** What a hand is busy with for a moment. */
type Errand = 'nose' | 'chin' | 'neck' | 'ear' | 'brow' | 'rub' | 'thigh' | 'watch' | 'hitch';
type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const, TRUNK = ['hips', 'spine', 'chest', 'upperChest'] as const, RAD = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** The trunk as it is dressed: how far its skin is from the middle, by height over the hips (5 cm) and by direction (15 degrees, 0 in front, 90 on the left). */
interface Girth { r: Float32Array; /** Height and depth of the four joints of the trunk over the hips. */ y: number[]; z: number[] }
const LOW = -0.3, ROWS = 19, COLS = 24, girths = new WeakMap<Prototype, Girth>();
function girthOf(p: Prototype): Girth {
  let g = girths.get(p); if (g) return g; const { shape: s } = p.far, n = s.P.length / 3, r = new Float32Array(ROWS * COLS), at = (j: number, k: number) => { let v = 0; for (let i = j; i > 0; i = i === J.upperChest ? J.chest : i === J.chest ? J.spine : 0) v += p.rest[i * 3 + k]; return v; }, own = new Set<number>([...TRUNK, 'leftUpperLeg', 'rightUpperLeg'].map((q) => J[q]));
  const o = J.hips * 16, y0 = -p.inverse[o + 13], z0 = -p.inverse[o + 14]; // the bind pose has no turns: only places
  for (let i = 0; i < n; i++) {
    let k = 0; for (let c = 1; c < 4; c++) if (s.W[i * 4 + c] > s.W[i * 4 + k]) k = c; if (!own.has(s.J[i * 4 + k])) continue;
    const x = s.P[i * 3], y = s.P[i * 3 + 1] - y0, z = s.P[i * 3 + 2] - z0, row = Math.round((y - LOW) / 0.05), col = ((Math.round(Math.atan2(x, z) / RAD / 15) % COLS) + COLS) % COLS; if (row >= 0 && row < ROWS) r[row * COLS + col] = Math.max(r[row * COLS + col], Math.hypot(x, z));
  }
  for (let again = 0; again < 8; again++) { const was = r.slice(); for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) if (!was[j * COLS + i]) { let sum = 0, m = 0; for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const q = j + a < 0 || j + a >= ROWS ? 0 : was[(j + a) * COLS + ((i + b + COLS) % COLS)]; if (q) { sum += q; m++; } } if (m) r[j * COLS + i] = sum / m; } }
  g = { r, y: TRUNK.map((q) => at(J[q], 1)), z: TRUNK.map((q) => at(J[q], 2)) }; girths.set(p, g); return g;
}
/** Mirrored joints: left for right. */
const MIRROR = Int16Array.from(JOINTS, (n) => J[n.startsWith('left') ? 'right' + n.slice(4) : n.startsWith('right') ? 'left' + n.slice(5) : n]);
/** A pose seen in a mirror, added to a sum of poses with weight `w`. */
export function addMirrored(q: Float32Array, w: number, to: Float32Array): void {
  for (let j = 0; j < N; j++) { const a = MIRROR[j] * 4, o = j * 4, x = q[a], y = -q[a + 1], z = -q[a + 2], s = q[a + 3], m = to[o] * x + to[o + 1] * y + to[o + 2] * z + to[o + 3] * s < 0 ? -w : w; to[o] += x * m; to[o + 1] += y * m; to[o + 2] += z * m; to[o + 3] += s * m; }
}

/** What the body lends for this: its bones, and the ways to lay a hand somewhere. */
export interface Limbs {
  readonly sk: Skeleton80; readonly proto: Prototype; readonly scale: readonly [number, number, number];
  lay(side: Side, x: number, y: number, z: number, fingers: number[], back: number[], elbow: number[], w: number): void;
  curl(side: Side, shape: string, w: number): void;
}
/** Where a hand rests on the trunk: height over the hips and direction, how far off the cloth; the fingers down, towards the middle and outwards; the back of the hand outwards, up and towards the middle; the elbow to the side, back and up. */
interface Rest { y: number; a: number; off: number; fingers: readonly [number, number, number]; back: readonly [number, number, number]; elbow: readonly [number, number, number]; palm: number; curl: string; /** Goes there round the body. */ round?: number }
const RESTS = {
  pocket: { y: -0.075, a: 60, off: -0.03, fingers: [0.94, 0.2, -0.26], back: [1, 0, -0.2], elbow: [0.3, 0.42, -0.25], palm: 0.055, curl: 'rest' }, // in the cloth, up to the wrist
  belt: { y: 0.075, a: 40, off: 0.03, fingers: [0.66, 0.74, 0.02], back: [1, 0.1, 0], elbow: [0.5, 0.2, -0.3], palm: 0.085, curl: 'hook' },
  hip: { y: 0.09, a: 84, off: 0.03, fingers: [0.42, 0.9, 0], back: [0.8, 0.6, 0], elbow: [0.62, 0.3, -0.05], palm: 0.085, curl: 'rest' },
  under: { y: -0.05, a: 5, off: 0.07, fingers: [0.62, 0.78, 0], back: [1, 0.15, 0], elbow: [0.36, 0.1, -0.35], palm: 0.085, curl: 'rest' },
  over: { y: -0.03, a: 7, off: 0.104, fingers: [0.5, 0.86, 0], back: [1, 0.2, 0], elbow: [0.38, 0.08, -0.35], palm: 0.085, curl: 'tube' },
  seam: { y: -0.17, a: 88, off: 0.03, fingers: [1, 0.03, 0.02], back: [1, 0, 0.1], elbow: [0.32, 0.12, -0.2], palm: 0.085, curl: 'rest' }, // on the seam of the trousers: attention
  behind: { y: 0.03, a: 172, off: 0.03, fingers: [0.72, 0.69, 0], back: [-1, 0, 0], elbow: [0.34, 0.42, -0.1], palm: 0.06, curl: 'rest', round: 0.3 },
  behind2: { y: 0.055, a: 170, off: 0.06, fingers: [0.62, 0.78, 0], back: [-1, 0.1, 0], elbow: [0.36, 0.42, -0.1], palm: 0.06, curl: 'tube', round: 0.3 },
} satisfies Record<string, Rest>;
/** Hands of each way to stand: of the side that was drawn, and of the other. */
const HANDS: Record<Arms, readonly [Rest | 'arm' | null, Rest | null]> = { hang: [null, null], folded: [null, null], pocket: [RESTS.pocket, null], pockets: [RESTS.pocket, RESTS.pocket], belt: [RESTS.belt, null], belts: [RESTS.belt, RESTS.belt], hip: [RESTS.hip, null], hips: [RESTS.hip, RESTS.hip], front: [RESTS.over, RESTS.under], back: [RESTS.behind2, RESTS.behind], arm: ['arm', null] };

/** What somebody leans on: behind him (`side` 0), or beside him on the left (1) or right (-1), and how far that is from where he stands, metres. `edge`: it reaches only so high, as a counter or the bonnet of a car does. */
export interface Support { side: 0 | 1 | -1; gap: number; edge: number | null }

/** Skirts, aprons and gowns have no trouser pockets. */
const NO_POCKETS = /skirt|party|blue_blouse|headscarf|nurse|cook|runner|creature|heavy_coat|doctor|firefighter|racing|afghan/, BELTED = /^(police|guard|soldier|worker|lumberjack|ranger)/;
/** How often somebody stands in each way, by who he is and by what he leans on. */
function habits(p: Prototype, mood: Mood, on: Support | null = null): [Arms, number][] {
  if (on) return habits(p, mood).map(([n, w]) => [n, w * (n === 'folded' ? 1.8 : n === 'pockets' || n === 'front' ? 1.5 : n === 'hips' || n === 'hip' ? 0 : n === 'back' ? (on.side || on.edge !== null ? 0 : 0.8) : n === 'hang' ? 0.35 : 1)]);
  const woman = p.sex === 'f', old = p.age > 58, pockets = NO_POCKETS.test(p.id) ? 0 : 1, belt = BELTED.test(p.id) ? 1 : 0; if (/creature/.test(p.id)) return [['hang', 1]]; if (p.child) return [['hang', 5], ['pocket', 1.2 * pockets], ['pockets', 1.5 * pockets], ['back', 1], ['arm', 0.8]];
  const list: [Arms, number][] = [['hang', woman ? 1.1 : 1], ['pocket', (woman ? 1.2 : 2.2) * pockets], ['pockets', (woman ? 0.8 : 1.6) * pockets], ['belt', belt ? 1.8 : woman ? 0.1 : 0.8], ['belts', belt ? 1.6 : woman ? 0 : 0.35], ['hip', woman ? 1.5 : 0.8], ['hips', 0.55], ['folded', woman ? 2.4 : 1.9], ['front', old ? 1.3 : belt ? 1.1 : 0.7], ['back', old ? 1.4 : belt ? 0.9 : 0.4], ['arm', woman ? 1.9 : 0.35]];
  const more: Partial<Record<Mood, Partial<Record<Arms, number>>>> = { angry: { folded: 1.8, hips: 3, hip: 1.6, back: 0.2 }, scared: { arm: 4, folded: 1.5, hips: 0, hip: 0.2, belts: 0.2 }, sad: { arm: 2.5, pockets: 1.5, hips: 0.1, hip: 0.3 }, tired: { pocket: 1.4, hip: 1.3, back: 0.5 }, hurt: { arm: 5, folded: 0.6, hips: 0, hip: 0.1 }, drunk: { hang: 2.5, folded: 0.5 } };
  return list.map(([n, w]) => [n, w * (more[mood]?.[n] ?? 1)]);
}
const draw = <T>(r: Random, list: readonly (readonly [T, number])[]): T => { let s = r.next() * list.reduce((a, b) => a + b[1], 0); for (const [v, w] of list) if ((s -= w) <= 0) return v; return list[list.length - 1][0]; };

const fl = new Float64Array(3), pl = new Float64Array(3), n3 = new Float64Array(3), u3 = new Float64Array(3), t3 = new Float64Array(3), c3 = new Float64Array(3), l3 = new Float64Array(3), f3 = new Float64Array(3), e4 = new Float64Array(4), h4 = new Float64Array(4), g4 = new Float64Array(4), feet = new Float64Array(16), turns = new Float64Array(20);
const SPINE = [J.hips, J.spine, J.chest, J.upperChest, J.neck], BACK = [J.spine, J.chest, J.upperChest, J.neck, J.head], FEET = [J.leftFoot, J.rightFoot], THIGHS = [J.leftUpperLeg, J.rightUpperLeg], SHINS = [J.leftLowerLeg, J.rightLowerLeg];
/**
 * How somebody stands when nothing else is asked of him: on one leg more than on the other, hips and shoulders tilted against each other, hands where such people keep them.
 * He sways a little all the time, now and then a hand goes somewhere, and once in some minutes he really shifts. Each has his own chance, so nobody stands like his neighbour.
 */
export class Stance {
  /** May he? The person says so: he stands, and nothing gives his hands a task. */
  on = false;
  /** What each arm is free to do, 0..1: something held, a gesture or a talk takes it. */
  readonly free = { left: 1, right: 1 };
  arms: Arms = 'hang';
  /** Asked for by the game: stays until something else is. */
  wish: Arms | null = null;
  mood: Mood = 'calm';
  /** The side that does it, where only one does: 1 left, -1 right. */
  side: 1 | -1;
  /** He talks, listens or was told to look at something: no time for the watch. */
  attentive = false;
  /** Somebody talks with him: then no hand goes to nose, ear or neck, and one that is there goes home. */
  polite = false;
  /** While this is set the eyes go there: to the watch, to the belt. */
  eyes: [number, number, number] | null = null;
  private readonly r: Random; private readonly p: Prototype;
  /** How much of it there is now, 0..1. @internal */ w = 0; private t: number;
  /** Which leg carries him, 1 left .. -1 right, where he is on the way there, and how far he leans on it. */
  private leg: number; private legNow: number; private lean: number;
  private readonly foot: { ahead: number; out: number; turn: number };
  private shiftIn: number; private armsIn: number; private errandIn: number; private settleIn: number;
  private readonly place: { left: Rest | 'arm' | null; right: Rest | 'arm' | null } = { left: null, right: null }; private readonly held = { left: 0, right: 0 };
  /** Folded arms are a recorded pose. */
  fold = 0; foldMirror = false; foldAt = 0;
  /** The small errands of the hands come more rarely: he has better ones, of all of his body (`whim` in habits.ts). `easy`: one of them is on, and no hand has to hurry out of its pocket. */ rarely = false; easy = false; /** A gesture is on: no errand at the same time. */ doing = false;
  private errand: { what: Errand; side: Side; t: number; go: number; stay: number; back: number; /** Cut short: so far along its way it was. */ kept?: number } | null = null;
  private readonly rate: number[];
  /** What he leans on, how much of him, and what he does with his legs there: both on the floor, one foot up against the wall, or crossed; and whether both hands hold on to the edge. */
  private prop: Support | null = null; private propped = false; private propW = 0; private legs: 'flat' | 'up' | 'crossed' = 'flat'; private grips = false;
  /** No hand lies exactly as the other one: height and direction of each. */
  private readonly off: { left: readonly [number, number]; right: readonly [number, number] };

  constructor(r: Random, p: Prototype) {
    this.r = r; this.p = p; this.side = r.chance(0.5) ? 1 : -1; this.leg = r.chance(0.5) ? 1 : -1; this.lean = r.range(0.35, 1); this.legNow = this.leg * this.lean; this.t = r.range(0, 500); this.foldMirror = r.chance(0.5); this.foldAt = r.range(0, 2);
    this.off = { left: [r.bell(0.012), r.bell(5)], right: [r.bell(0.012), r.bell(5)] };
    this.foot = { ahead: r.range(0.02, 0.1), out: r.range(0, 0.045), turn: r.range(0.08, 0.42) }; this.rate = [r.range(0.7, 1.1), r.range(1.5, 2.3), r.range(0.55, 0.95), r.range(1.3, 2.1)];
    this.shiftIn = r.range(20, 200); this.armsIn = r.range(18, 70); this.errandIn = r.range(4, 22); this.settleIn = r.range(4, 20); this.take(draw(r, habits(p, 'calm')), true);
  }
  /** Another way to stand. `swap`: may change the side as well. */
  take(a: Arms, at = false): void {
    this.arms = a; const [one, two] = HANDS[a], s: Side = this.side > 0 ? 'left' : 'right', o: Side = s === 'left' ? 'right' : 'left'; this.next = { [s]: one, [o]: two } as { left: Rest | 'arm' | null; right: Rest | 'arm' | null };
    if (at) { this.place.left = this.next.left; this.place.right = this.next.right; this.held.left = this.place.left ? 1 : 0; this.held.right = this.place.right ? 1 : 0; this.fold = a === 'folded' ? 1 : 0; }
  }
  private next: { left: Rest | 'arm' | null; right: Rest | 'arm' | null } = { left: null, right: null };
  /** Leans on something from now on, or stands free again. `at`: is there already, for whoever is found so. `foot`: one foot against the wall too, unless he is too old for that or wears a skirt. */
  against(s: Support | null, at = false, foot = false): void {
    if (!s) { this.propped = false; return; } const r = this.r, nimble = this.p.age < 55 && !this.p.child, skirt = NO_POCKETS.test(this.p.id); this.prop = s; this.propped = true; if (at) this.propW = 1;
    this.legs = s.side ? (r.chance(nimble ? 0.65 : 0.25) ? 'crossed' : 'flat') : s.edge === null && r.chance(nimble && !skirt ? (foot ? 1 : 0.42) : 0.06) ? 'up' : r.chance(nimble ? 0.4 : 0.15) ? 'crossed' : 'flat'; this.grips = s.edge !== null && !s.side && r.chance(0.4);
    if (s.side) this.leg = s.side; this.lean = r.range(0.7, 1); if (!this.wish) this.take(this.grips ? 'hang' : draw(r, habits(this.p, this.mood, s)), at);
  }
  get leaning(): number { return this.propW; }
  /** What he leans on. */
  get support(): Support | null { return this.propped ? this.prop : null; }
  /** Does this hand rest somewhere? Then the other one talks. */
  keeps(side: Side): boolean { return this.on && (this.arms === 'folded' || !!this.next[side] || (this.grips && this.propped)); }
  get weight(): number { return this.w; }
  /** Is this hand at his nose, his ear or his neck just now? From there it has a long way to anything else. */
  away(side: Side): boolean { return !!this.errand && (this.errand.side === side || this.errand.what === 'hitch') && this.reach > 0.25; }

  /** Every step of the game: when he changes what. */
  step(dt: number): void {
    const r = this.r; this.w += clamp((this.on ? 1 : 0) - this.w, -dt * (this.easy ? 1.7 : 3.4), dt * 1.7); this.t += dt; this.legNow += (this.leg * this.lean - this.legNow) * ease(1.9, dt); this.foldAt += dt * 0.42;
    this.propW += clamp((this.on && this.propped ? 1 : 0) - this.propW, -dt * 1.7, dt * 1.25);
    this.fold += clamp((this.arms === 'folded' && this.on && this.held.left + this.held.right < 0.3 ? 1 : 0) - this.fold, -dt * 1.5, dt * 1.2);
    for (const s of SIDES) { // a hand leaves one place before it goes to another
      const want = this.next[s], here = this.place[s] === want; if (!here && this.held[s] <= 0) this.place[s] = want; this.held[s] = clamp(this.held[s] + (here && want && this.on && this.arms !== 'folded' ? (this.fold < 0.35 ? dt * 1.2 : 0) : -dt * 1.5), 0, 1);
    }
    if (this.polite || this.doing) { this.errandIn = Math.max(this.errandIn, 2); const e = this.errand; if (e && e.t < e.go + e.stay) e.t = e.go + e.stay + e.back * (1 - Math.min(1, e.t / e.go)); }
    const e = this.errand; if (e) { e.t += dt; this.eyes = e.what === 'watch' && !this.attentive && e.t > 0.15 && e.t < e.go + e.stay ? this.look : null; if ((!this.on || this.free[e.side] < 0.5) && e.t < e.go + e.stay) { e.kept = smooth(clamp((e.t - e.go) / e.stay, 0, 1)); /* and from as far along the brow as it had come */ e.t = e.go + e.stay + e.back * (1 - Math.min(1, e.t / e.go)); /* something else begins: the hand goes home from where it is, it is not there at once */ } if (e.t > e.go + e.stay + e.back || this.w < 0.02 || this.free[e.side] < 0.02) { this.errand = null; this.eyes = null; } }
    if (!this.on) return;
    if ((this.settleIn -= dt) < 0) { this.settleIn = r.range(7, 24); this.lean = r.range(this.propped ? 0.7 : 0.3, 1); } // eases one leg, but stays on it
    if ((this.shiftIn -= dt) < 0) { this.shiftIn = 60 + r.next() ** 2 * 260; if (!(this.propped && this.prop!.side)) this.leg = -this.leg; this.lean = r.range(0.45, 1); this.foot.ahead = r.range(0.02, 0.1); this.foot.turn = r.range(0.08, 0.42); }
    if ((this.armsIn -= dt) < 0) { this.armsIn = r.range(25, 95); if (!this.wish) { if (r.chance(0.5)) this.side = this.side > 0 ? -1 : 1; const on = this.propped ? this.prop : null; let a = draw(r, habits(this.p, this.mood, on)); if (a === this.arms) a = draw(r, habits(this.p, this.mood, on)); if (on && on.edge !== null && !on.side && (this.grips = r.chance(0.35))) a = 'hang'; this.take(a); } }
    if ((this.errandIn -= dt) < 0) { this.errandIn = r.range(10, 30) * (this.mood === 'scared' ? 0.6 : 1) * (this.rarely ? 2.5 : 1); if (!this.errand && !/creature/.test(this.p.id)) this.go(); }
  }
  private go(): void {
    const r = this.r, free = SIDES.filter((s) => this.free[s] > 0.95 && !(this.arms === 'folded' && r.chance(0.6))), s = free.length ? r.pick(free) : null; if (!s) return;
    const what = draw<Errand>(r, [['nose', 1.5], ['chin', 1.2], ['neck', 1.1], ['ear', 0.7], ['brow', this.mood === 'tired' ? 1.2 : 0.4], ['rub', this.p.sex === 'f' || this.mood === 'scared' ? 1.5 : 0.6], ['thigh', NO_POCKETS.test(this.p.id) ? 0 : 1], ['watch', this.p.child || s === 'right' || this.attentive ? 0 : 1], ['hitch', free.length > 1 && this.p.sex === 'm' && !NO_POCKETS.test(this.p.id) ? 0.9 : 0]]);
    const long = what === 'neck' || what === 'ear' ? 1.4 : 1; this.errand = { what, side: s, t: 0, go: r.range(0.55, 0.8) * long, stay: what === 'watch' ? r.range(1, 1.9) : what === 'hitch' ? 0.7 : what === 'brow' || what === 'thigh' ? r.range(0.5, 0.9) : r.range(0.6, 2.3), back: r.range(0.6, 0.95) * long };
  }
  private readonly look: [number, number, number] = [0, 1, 0.4];

  /** Mixes folded arms into a pose, before the bones are worked out. `mask`: which joints. */
  crossed(q: Float32Array, clip: Clip | undefined, tmp: Float32Array, tmp2: Float32Array, mask: Float32Array, mix: (q: Float32Array, o: number, p: Float32Array, k: number, w: number) => void): void {
    const w = smooth(this.fold) * smooth(this.w) * smooth(Math.min(this.free.left, this.free.right)) * (this.errand ? 1 - this.reach * 0.999 : 1); if (w < 0.002 || !clip) return; let p = tmp; p.fill(0); clip.sample(this.foldAt % clip.seconds, 1, p); if (this.foldMirror) { tmp2.fill(0); addMirrored(p, 1, tmp2); p = tmp2; }
    for (let j = 0; j < N; j++) { const a = w * mask[j]; if (a > 0.002) mix(q, j * 4, p, j * 4, a); }
  }
  /** How far the hand is on its errand: 0 at home, 1 there. */
  private get reach(): number { const e = this.errand; return !e ? 0 : e.t < e.go ? smooth(e.t / e.go) : e.t < e.go + e.stay ? 1 : 1 - smooth((e.t - e.go - e.stay) / e.back); }

  /** Hips over the leg that carries him, shoulders against them, the other foot a little ahead and turned out. The feet stay where the pose had them. */
  pelvis(b: Limbs): void {
    const { sk } = b, P = sk.P, Q = sk.Q, w = smooth(this.w), a = smooth(this.propW), q = a > 0.003 ? this.prop : null; if (w < 0.003 && !q) return; const free = 1 - 0.65 * a, L = this.legNow * w * free, T = this.t, [r1, r2, r3, r4] = this.rate, k = this.p.hip / 0.93;
    for (let i = 0; i < 2; i++) { const j = FEET[i] * 3, o = FEET[i] * 4, u = THIGHS[i] * 3, f = i * 8; for (let c = 0; c < 3; c++) feet[f + c] = P[j + c]; for (let c = 0; c < 4; c++) feet[f + 3 + c] = Q[o + c]; feet[f + 7] = Math.hypot(P[u] - P[j], P[u + 1] - P[j + 1], P[u + 2] - P[j + 2]); }
    // Nobody stands still: a slow wander of a centimetre, more forwards and back than sideways.
    const sx = (Math.sin(T * r1 * 0.9) * 0.6 + Math.sin(T * r2 + 1) * 0.3) * 0.0055 * w * free, sz = (Math.sin(T * r3) * 0.65 + Math.sin(T * r4 + 2) * 0.3) * 0.0085 * w * (1 - a);
    sk.hips[0] += (L * 0.034 + sx) * k; sk.hips[1] -= (0.004 + 0.011 * Math.abs(L)) * k; sk.hips[2] += sz * k; let roll = 0; const D = q ? q.gap / b.scale[0] : 0;
    if (q) { // hips or shoulder up to what holds him; how far down that takes the hips the legs say
      let dx = 0, dz = 0; if (!q.side) dz = (-(D - this.depth(q.edge === null ? -0.05 : clamp(q.edge / b.scale[1] - sk.hips[1], -0.28, 0.02), 180) - 0.004) - sk.hips[2]) * a; else { const s = (D - 0.07 * k) * q.side - P[(q.side > 0 ? J.leftUpperArm : J.rightUpperArm) * 3]; dx = s * 0.56 * a; roll = -s * 0.62 * a; }
      let drop = 0; for (let i = 0; i < 2; i++) { if (this.legs === 'up' && this.raised(SIDES[i]) > 0.2) continue; const u = THIGHS[i] * 3, f = i * 8, x = P[u] + dx - feet[f], z = P[u + 2] + dz - feet[f + 2], h = P[u + 1] - feet[f + 1]; drop = Math.max(drop, h - Math.sqrt(Math.max(h * h * 0.6, (feet[f + 7] * 0.999) ** 2 - x * x - z * z))); } sk.hips[0] += dx; sk.hips[2] += dz; sk.hips[1] -= drop;
    }
    for (let i = 0; i < 3; i++) P[i] = sk.hips[i];
    const bend = (i: number, pitch: number, yaw: number, tilt: number): void => { euler(e4, pitch, yaw, tilt); for (let c = 0; c < 4; c++) turns[i * 4 + c] = e4[c]; };
    bend(0, 0, L * 0.05, L * 0.072 + roll); bend(1, 0, -L * 0.03, -L * 0.045 - sx * 1.5 + roll * 0.38); bend(2, 0, -L * 0.03, -L * 0.045 - sx * 1.5 + roll * 0.38); bend(3, -sz * 1.2, -L * 0.01, -L * 0.02); bend(4, 0, 0, L * 0.028 - roll * 0.75); sk.chain(SPINE, turns);
    if (q && !q.side) { // the shoulder blades follow, as far as there is something for them; the head stays upright
      let lean = 0.05 * a; if (q.edge === null) { this.skin(sk, 0.4 * k, 180); lean = -clamp((c3[2] + D - 0.006) / (0.27 * k), -0.25, 0.42) * a; } bend(0, lean * 0.6, 0, 0); bend(1, lean * 0.4, 0, 0); bend(2, 0, 0, 0); bend(3, -lean * 0.45, 0, 0); bend(4, -lean * 0.45, 0, 0); sk.chain(BACK, turns);
    }
    for (let i = 0; i < 2; i++) {
      const s = SIDES[i], k2 = i ? -1 : 1, loose = clamp(-this.legNow * k2, 0, 1) * w * (1 - a), f = i * 8, j = FEET[i], turn = this.foot.turn * loose * k2, up = q ? this.raised(s) * a : 0; let x = feet[f] + k2 * this.foot.out * loose, y = feet[f + 1], z = feet[f + 2] + this.foot.ahead * loose, pitch = 0;
      if (up > 0 && this.legs === 'up') { y += (0.34 * k - y) * up; z += (-D + 0.1 * k - z) * up; pitch = 1.12 * up; } else if (up > 0 && this.legs === 'crossed') { const o = 8 - f; x += (feet[o] - k2 * 0.045 * k - x) * up; z += (feet[o + 2] + 0.13 * k - z) * up; y += 0.045 * k * up; pitch = 0.42 * up; }
      sk.reach(THIGHS[i], SHINS[i], j, x, y, z, x + (up ? k2 * 0.04 : 0), P[1] - 0.3, P[2] + 1, up > 0 && this.legs === 'up' ? up : 0);
      for (let c = 0; c < 4; c++) h4[c] = feet[f + 3 + c]; if (turn || pitch) { euler(g4, pitch, turn, 0); qmul(e4, 0, g4, 0, h4, 0); sk.setQ(j, e4); } else sk.setQ(j, h4); sk.below(j);
    }
  }
  /** How much of its way to the wall, or over the other foot, the foot has gone that carries nothing. */
  private raised(s: Side): number { return this.legs === 'flat' ? 0 : smooth((-this.legNow * (s === 'left' ? 1 : -1) - 0.15) / 0.4); }
  /** How far the skin is from the axis of the trunk, so high over the hips, in a direction. */
  private depth(y: number, deg: number): number { const g = girthOf(this.p), row = clamp((y - LOW) / 0.05, 0, ROWS - 1.001), j = Math.floor(row), i = ((Math.round(deg / 15) % COLS) + COLS) % COLS; return g.r[j * COLS + i] * (1 - row + j) + g.r[(j + 1) * COLS + i] * (row - j); }

  /** A point on the clothes in `c3`, the way out of the body in `n3`, up in `u3` and round it to the left in `t3`. */
  private skin(sk: Skeleton80, y: number, deg: number): void {
    const g = girthOf(this.p), row = clamp((y - LOW) / 0.05, 0, ROWS - 1.001), col = (((deg / 15) % COLS) + COLS) % COLS, j0 = Math.floor(row), i0 = Math.floor(col), fy = row - j0, fx = col - i0, at = (j: number, i: number) => g.r[j * COLS + (i % COLS)], r = (at(j0, i0) * (1 - fx) + at(j0, i0 + 1) * fx) * (1 - fy) + (at(j0 + 1, i0) * (1 - fx) + at(j0 + 1, i0 + 1) * fx) * fy;
    let k = 0; while (k < 3 && y > g.y[k + 1] - 0.02) k++; const j = J[TRUNK[k]], sn = Math.sin(deg * RAD), cs = Math.cos(deg * RAD), Q = sk.Q, P = sk.P; axisOf(Q, j * 4, sn * r, y - g.y[k], cs * r - g.z[k], c3); for (let i = 0; i < 3; i++) c3[i] += P[j * 3 + i]; axisOf(Q, j * 4, sn, 0, cs, n3); axisOf(Q, j * 4, 0, 1, 0, u3); axisOf(Q, j * 4, cs, 0, -sn, t3);
  }
  private rest(b: Limbs, s: Side, q: Rest, w: number): void {
    const k = s === 'left' ? 1 : -1, { fingers: [fd, fi, fo], back: [bo, bu, bi], elbow: [es, eb, eu] } = q, z = this.p.hip / 0.93, live = Math.sin(this.t * 1.1 + k) * 0.002; this.skin(b.sk, (q.y + this.off[s][0]) * z + live, (q.a + (q.a > 20 && q.a < 150 ? this.off[s][1] : 0)) * k);
    // Towards the middle of the front: against the way round to the left on the left side, with it on the right one.
    const f = [0, 1, 2].map((i) => -u3[i] * fd - t3[i] * k * fi + n3[i] * fo), h = [0, 1, 2].map((i) => n3[i] * bo + u3[i] * bu - t3[i] * k * bi), l = Math.hypot(f[0], f[1], f[2]), out = q.off + (q.round ?? 0) * Math.sin(Math.PI * w) * 0.4; axisOf(b.sk.Q, J.hips * 4, 1, 0, 0, l3); const at = (i: number) => c3[i] + n3[i] * out - (f[i] / l) * q.palm * z + l3[i] * k * (q.round ?? 0) * Math.sin(Math.PI * w);
    b.lay(s, at(0), at(1), at(2), f, h, [k * es, eu, -eb], w); b.curl(s, q.curl, w);
  }
  /** Where a hand lies on belt, hip, pocket or back, for whoever else sends one there (touch.ts): the wrist, how the hand is turned, and the elbow. */
  lie(b: Limbs, s: Side, what: 'belt' | 'hip' | 'pocket' | 'back' | 'seam', out: { at: Float64Array; turn: Float64Array; elbow: Float64Array; shape: string }): void {
    const q = RESTS[what === 'back' ? 'behind' : what], k = s === 'left' ? 1 : -1, { fingers: [fd, fi, fo], back: [bo, bu, bi], elbow: [es, eb, eu] } = q, z = this.p.hip / 0.93; this.skin(b.sk, q.y * z, q.a * k); for (let i = 0; i < 3; i++) { fl[i] = -u3[i] * fd - t3[i] * k * fi + n3[i] * fo; pl[i] = -(n3[i] * bo + u3[i] * bu - t3[i] * k * bi); }
    turned(out.turn, fl, pl, s); for (let i = 0; i < 3; i++) out.at[i] = c3[i] + n3[i] * q.off - fl[i] * q.palm * z; out.elbow[0] = k * es; out.elbow[1] = eu; out.elbow[2] = -eb; out.shape = q.curl === 'hook' ? 'hook' : 'rest';
  }
  /** A place on the clothes of his trunk, and the way out of the body there, in his own space: so high over the hips, in that direction (0 in front, 90 on the left). For the hands of others. */
  cloth(b: Limbs, y: number, deg: number, at: Float64Array, out: Float64Array): void { this.skin(b.sk, y, deg); for (let i = 0; i < 3; i++) { at[i] = c3[i]!; out[i] = n3[i]!; } }
  /** One hand on the other arm, just above the elbow or along it. */
  private onArm(b: Limbs, s: Side, w: number, up: number): void {
    const k = s === 'left' ? 1 : -1, o = s === 'left' ? 'right' : 'left', P = b.sk.P, a = J[o + 'UpperArm'] * 3, e = J[o + 'LowerArm'] * 3, z = this.p.hip / 0.93; axisOf(b.sk.Q, J.chest * 4, 0, 0, 1, f3); axisOf(b.sk.Q, J.chest * 4, 1, 0, 0, l3);
    const c = [0, 1, 2].map((i) => P[e + i] + (P[a + i] - P[e + i]) * up + f3[i] * 0.052 * z + l3[i] * k * 0.02), f = [0, 1, 2].map((i) => -l3[i] * k * 0.93 - f3[i] * 0.12 + (i === 1 ? 0.3 : 0)), at = [0, 1, 2].map((i) => c[i] - f[i] * 0.085 * z); this.skin(b.sk, at[1] - P[1], 12 * k); const lack = c3[2] + 0.05 - at[2]; if (lack > 0) at[2] += lack; // over the belly
    b.lay(s, at[0], at[1], at[2], f, [f3[0], f3[1] + 0.25, f3[2]], [k * 0.3, -0.42, 0.02], w); b.curl(s, 'tube', w);
  }
  private errands(b: Limbs, s: Side, w: number): void {
    const e = this.errand!, { sk } = b, P = sk.P, k = s === 'left' ? 1 : -1, z = this.p.hip / 0.93, on = e.t - e.go, h = J.head * 3, rub = on > 0 && on < e.stay ? Math.sin(on * 19) : 0, along = e.kept ?? smooth(clamp(on / e.stay, 0, 1)); axisOf(sk.Q, J.head * 4, 0, 0, 1, f3); axisOf(sk.Q, J.head * 4, 1, 0, 0, l3); axisOf(sk.Q, J.head * 4, 0, 1, 0, u3);
    /** A point of the head's own space with the fingertips there; fingers and back of the hand in it as well: out to this side, up, ahead. */
    const touch = (x: number, y: number, q: number, f: readonly [number, number, number], back: readonly [number, number, number], elbow: number[], far = 0.158, from = h) => {
      const F = [0, 1, 2].map((i) => l3[i] * k * f[0] + u3[i] * f[1] + f3[i] * f[2]), l = Math.hypot(...F), H = J[(s + 'Hand') as 'leftHand'] * 3, U = J[(s + 'UpperArm') as 'leftUpperArm'] * 3, end = [0, 1, 2].map((i) => P[from + i] + (l3[i] * k * x + u3[i] * y + f3[i] * q) * z - (F[i] / l) * far * z), ahead = 0.17 * Math.sin(Math.PI * w);
      // On the way up and down the hand goes round the shoulder, before him, and never nearer to it than an arm can be folded: straight through it the elbow would be thrown about.
      const v = [0, 1, 2].map((i) => P[H + i] + (end[i] - P[H + i]) * w + f3[i] * ahead - P[U + i]), near = Math.hypot(...v), least = Math.min(0.22 * z, Math.hypot(end[0] - P[U], end[1] - P[U + 1], end[2] - P[U + 2])); if (near < least) { const o = 1.4 * (least - near); for (let i = 0; i < 3; i++) v[i] += f3[i] * o; const m = least / (Math.hypot(...v) || 1); for (let i = 0; i < 3; i++) v[i] *= Math.max(1, m); }
      const at = (i: number) => P[H + i] + (P[U + i] + v[i] - P[H + i]) / Math.max(w, 0.02); b.lay(s, at(0), at(1), at(2), F, [0, 1, 2].map((i) => l3[i] * k * back[0] + u3[i] * back[1] + f3[i] * back[2]), elbow, w);
    };
    // The wrist stays before the shoulder or above it: beside it no arm folds up so far, and the elbow would not know where to go.
    if (e.what === 'nose') { touch(0.004 + rub * 0.005, 0.045, 0.125, [-0.42, 0.72, -0.35], [0.55, 0.3, 0.75], [k * 0.28, -0.5, 0.12]); b.curl(s, 'rest', w); }
    else if (e.what === 'chin') { touch(0.012, -0.02 + rub * 0.003, 0.108, [-0.45, 0.66, -0.4], [0.5, 0.1, 0.8], [k * 0.25, -0.5, 0.12]); b.curl(s, 'hook', w); }
    else if (e.what === 'ear') { touch(0.083, 0.035 + rub * 0.006, -0.005, [-0.25, 0.62, -0.74], [0.93, 0.3, -0.06], [k * 0.4, -0.35, 0.1]); b.curl(s, 'rest', w); }
    else if (e.what === 'neck') { touch(0.025, -0.02 + rub * 0.012, -0.084, [-0.62, -0.25, -0.7], [0.72, -0.1, -0.6], [k * 0.45, 0.05, 0.3], 0.13); b.curl(s, 'rest', w); }
    else if (e.what === 'brow') { touch(0.07 - 0.13 * along, 0.1, 0.112, [-0.9, 0.3, -0.1], [0.05, 0.35, 0.95], [k * 0.5, -0.12, 0.15], 0.1); b.curl(s, 'rest', w); }
    else if (e.what === 'rub') this.onArm(b, s, w, 0.15 + 0.5 * (0.5 - 0.5 * Math.cos(along * 9.4)));
    else if (e.what === 'thigh') this.rest(b, s, { ...RESTS.pocket, y: -0.1 - 0.13 * along, a: 72, off: 0.026, fingers: [1, 0.1, 0], back: [1, 0, 0], palm: 0.08 }, w);
    else if (e.what === 'hitch') this.rest(b, s, { ...RESTS.belt, y: 0.06 + 0.03 * smooth(along * 2), a: 62 }, w);
    else { // the watch: the forearm comes up before the chest, and the eyes go down to it
      const c = J.chest * 3; axisOf(sk.Q, J.chest * 4, 0, 0, 1, f3); axisOf(sk.Q, J.chest * 4, 1, 0, 0, l3); const at = [0, 1, 2].map((i) => P[c + i] + f3[i] * 0.3 * z + l3[i] * k * 0.02 + (i === 1 ? 0.03 * z : 0)); this.look[0] = at[0]; this.look[1] = at[1]; this.look[2] = at[2];
      b.lay(s, at[0], at[1], at[2], [0, 1, 2].map((i) => -l3[i] * k * 0.95 + f3[i] * 0.25 + (i === 1 ? 0.08 : 0)), [f3[0] * -0.35, 0.92, f3[2] * -0.35], [k * 0.45, -0.32, 0.1], w); b.curl(s, 'rest', w);
    }
  }
  /** The heels of both hands on the edge of what he leans on, the fingers over it. */
  private onEdge(b: Limbs, s: Side, w: number): void {
    const k = s === 'left' ? 1 : -1, q = this.prop!, z = this.p.hip / 0.93; b.lay(s, k * 0.27 * z + b.sk.P[0], q.edge! / b.scale[1] + 0.03, -q.gap / b.scale[0] - 0.045, [k * 0.42, -0.3, 0.85], [k * 0.1, 0.95, 0.3], [k * 0.3, 0.05, -0.5], w); b.curl(s, 'hook', w);
  }
  /** Hands where they rest, or on their errand. */
  hands(b: Limbs): void {
    const w = smooth(this.w); if (w < 0.003) return; const e = this.errand, far = this.reach, edge = this.grips && this.arms === 'hang' ? smooth(this.propW * 1.6 - 0.6) : 0;
    for (const s of SIDES) {
      const f = smooth(this.free[s]) * w, q = this.place[s], mine = e && (e.side === s || e.what === 'hitch'), k = smooth(this.held[s]) * f * (mine ? 1 - far : 1); if (k > 0.003 && q) { if (q === 'arm') this.onArm(b, s, k, 0.12); else this.rest(b, s, q, k); }
      else if (edge * f > 0.003 && !q) this.onEdge(b, s, edge * f * (mine ? 1 - far : 1));
      if (mine && far * f > 0.003) this.errands(b, s, far * f);
    }
  }
}
