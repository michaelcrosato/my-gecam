import { Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Body, Held, Worker } from './body.ts';
import { axes, marked } from './inhand.ts';
import { swing } from './keys.ts';
import { J } from './rig.ts';

/**
 * At a drum kit. What is struck when is written down like music, sixteenth by sixteenth; at that moment the tip of the stick is on that skin or that cymbal, whichever kit it is and however long his arms are. In between it springs back and waits,
 * the higher the more time it has. Trunk and head are those of the recording, bent forward to the drums.
 */
type Side = 'left' | 'right';
/**
 * The pattern goes round. One letter for every sixteenth: h hi-hat, s snare, t the first tom, T the second one, f floor tom, c crash, r ride, a dot for nothing. `hat`: the hand on the side where the hi-hat stands; `back`: the other one; `foot`: k, the bass drum.
 */
export interface Beat { readonly bpm: number; readonly hat: string; readonly back: string; readonly foot: string }

const MARKS: Record<string, string> = { h: 'hihat edge', s: 'snare', t: 'tom', T: 'tom2', f: 'floor tom', c: 'crash edge', r: 'ride edge' }, NAMES: Record<string, string> = { h: 'hihat', s: 'snare', t: 'tom', T: 'tom2', f: 'floor', c: 'crash', r: 'ride', k: 'kick' };
/** Metres above the skin where the stick rests on its way, by the seconds from one stroke to the next; and how far the tip is below the hand when it strikes, as a sine. */
const lift = (gap: number): number => Math.min(0.3, 0.05 + gap * 0.38), DIPS = -0.13;
const UP = new Vector3(0, 1, 0), into = new Matrix4(), flat = new Vector3(), dir = new Vector3(), thumb = new Vector3(), side_ = new Vector3(), tip = new Vector3(), over = new Vector3(), at = new Vector3(), basis = new Matrix4(), q = new Quaternion(), grip = new Quaternion(), wrist = new Float64Array(3), turn = new Float64Array(4), elbow = new Float64Array(3), way = new Float64Array(3);

interface Hand { /** Sixteenths at which it strikes, and what. */ readonly beats: readonly (readonly [number, string])[]; /** Metres that the trunk helps it just now, and which way. */ help: number; readonly way: Float64Array; /** Where the wrist was last, and how turned: the sticks are gone a moment before the arms are down. */ readonly at: Float64Array; readonly turn: Float64Array; seen: boolean }
const beatsOf = (s: string): (readonly [number, string])[] => [...s].map((c, i) => [i, c] as const).filter((b) => b[1] !== '.' && b[1] !== ' ');

export class AtDrums implements Worker {
  private readonly kit: Object3D; private readonly beat: Beat; private readonly long: number; private readonly arms: Record<Side, Hand>; private readonly feet: readonly (readonly [number, string])[]; private readonly kicks: Side; private readonly marks = new Map<string, Vector3>();
  /** Sixteenths since he began: he lifts the sticks first. */ private t = -4; private w = 0; /** 0: it is over. */ want = 1;
  constructor(kit: Object3D, beat: Beat) {
    this.kit = kit; this.beat = beat; this.long = beat.hat.length; kit.updateWorldMatrix(true, true); const place = (n: string): Vector3 | null => { const o = kit.getObjectByName(n); return o ? kit.worldToLocal(o.getWorldPosition(new Vector3())) : null; }, seat = place('seat');
    for (const [k, n] of Object.entries(MARKS)) { const p = place(n); if (!p) continue; if (seat && /[stTf]/.test(k)) { const x = seat.x - p.x, z = seat.z - p.z, l = Math.hypot(x, z) || 1; p.x += (x / l) * 0.05; p.z += (z / l) * 0.05; } /* the near half of a skin */ this.marks.set(k, p); }
    const left = (this.marks.get('h')?.x ?? 1) > 0; /* the drummer looks to +z of the kit, so his left is +x */ this.kicks = left ? 'right' : 'left'; const hand = (row: string): Hand => ({ beats: beatsOf(row), help: 0, way: new Float64Array(3), at: new Float64Array(3), turn: new Float64Array(4), seen: false }), hat = hand(beat.hat), back = hand(beat.back); this.arms = left ? { left: hat, right: back } : { left: back, right: hat }; this.feet = beatsOf(beat.foot);
  }
  busy(): boolean { return false; }
  step(dt: number): boolean {
    this.w = Math.max(0, Math.min(1, this.w + (this.want ? dt : -dt) / 0.45)); const was = this.t; this.t += (dt * this.beat.bpm * 4) / 60; const hit = this.kit.userData['hit'] as ((n: string, strength?: number) => void) | undefined;
    if (hit && this.want && this.w > 0.7) for (const list of [this.arms.left.beats, this.arms.right.beats, this.feet]) for (const [i, c] of list) { const n = Math.floor((this.t - i) / this.long); if (this.t >= 0 && n >= 0 && was < i + n * this.long) hit(NAMES[c]!, i % 4 === 0 ? 1 : 0.7); }
    return this.want > 0 || this.w > 0;
  }
  /** Which place of the kit the tip is over now, in `over`; says how many metres above it, or -1: this hand has nothing to play. */
  private goes(s: Side): number {
    const { beats } = this.arms[s], n = this.long; if (!beats.length) return -1; const first = beats[0]!, early = this.t < first[0], t = ((this.t % n) + n) % n, i = beats.findLastIndex((b) => b[0] <= t), a = early ? first : beats[i < 0 ? beats.length - 1 : i]!, b = early ? first : beats[(i + 1) % beats.length]!;
    // Before his first stroke he holds the stick up over that drum for two beats, as if he had struck there already.
    const t1 = early ? first[0] : i + 1 >= beats.length ? b[0] + n : b[0], t0 = early ? t1 - 8 : i < 0 ? a[0] - n : a[0], u = early ? Math.max(0.5, (this.t - t0) / 8) : (t - t0) / (t1 - t0), p = this.marks.get(a[1]), r = this.marks.get(b[1]); if (!p || !r) return -1;
    over.lerpVectors(p, r, swing((u - 0.1) / 0.75)); return lift(((t1 - t0) * 15) / this.beat.bpm) * (u < 0.5 ? 1 - (1 - 2 * u) ** 2 : 1 - (2 * u - 1) ** 2.4);
  }
  /** Wrist and turn of this hand for its stick to be there, `high` metres above the skin: most of that comes out of the wrist. */
  private holds(b: Body, s: Side, h: Held, high: number): boolean {
    if (!marked(h, 'tip', tip)) return false; axes(h, grip); const P = b.sk.P, a = J[`${s}UpperArm`]! * 3, k = s === 'right' ? 1 : -1, long = Math.hypot(tip.x, tip.y, tip.z); at.copy(over).applyMatrix4(into); flat.set(at.x - P[a]!, 0, at.z - P[a + 2]!).normalize(); const sin = Math.min(0.75, DIPS + (high * 0.75) / long), cos = Math.sqrt(1 - sin * sin);
    dir.copy(flat).multiplyScalar(cos).addScaledVector(UP, sin); thumb.set(flat.z * k * 0.8, 0.6, -flat.x * k * 0.8); side_.crossVectors(thumb, dir).normalize(); thumb.crossVectors(dir, side_); q.setFromRotationMatrix(basis.makeBasis(side_, thumb, dir)).multiply(grip.invert()); at.y += high; at.sub(tip.applyQuaternion(q)); at.toArray(wrist); q.toArray(turn); return true;
  }
  private frame(b: Body): void { this.kit.updateWorldMatrix(true, false); into.multiplyMatrices(b.back, this.kit.matrixWorld); }
  lean(b: Body, dt = 1 / 60): void {
    this.frame(b); const W = swing(this.w); way[0] = 0; way[1] = -0.25; way[2] = 1; b.follow('head', way, 0.2 * W);
    for (const s of ['left', 'right'] as const) { const n = this.arms[s], h = b.held[s], far = h && this.goes(s) >= 0 && this.holds(b, s, h, 0.05) ? Math.min(0.3, b.short(s, wrist, n.way)) * W : 0; n.help += (far - n.help) * (1 - Math.exp(-dt * (h ? 16 : 7))); if (n.help > 1e-3) b.follow(s, n.way, n.help); }
  }
  hands(b: Body): void {
    this.frame(b); const W = swing(this.w); if (W < 0.003) return; for (const s of ['left', 'right'] as const) { const n = this.arms[s], h = b.held[s], high = h ? this.goes(s) : -1; if (high >= 0 && this.holds(b, s, h!, high)) { n.at.set(wrist); n.turn.set(turn); n.seen = true; } if (!n.seen) continue; elbow[0] = s === 'left' ? 0.55 : -0.55; elbow[1] = -0.8; elbow[2] = -0.25; b.put(s, n.at, n.turn, elbow, 0.45, W); }
  }
  /** The foot at the bass drum: up before the beat, and down on it. */
  legs(b: Body): void {
    const W = swing(this.w); if (W < 0.01 || !this.feet.length || this.t < 0) return; const n = this.long, t = this.t % n; let up = 0; for (const [i] of this.feet) { const d = (((i - t) % n) + n) % n; if (d < 1.5) up = Math.max(up, Math.sin((Math.PI * d) / 1.5)); } if (up < 0.01) return;
    const s = this.kicks, { P } = b.sk, j = J[`${s}Foot`]!, a = J[`${s}UpperLeg`]!, l = J[`${s}LowerLeg`]!; b.sk.reach(a, l, j, P[j * 3]!, P[j * 3 + 1]! + 0.045 * up * W, P[j * 3 + 2]!, P[l * 3]!, P[l * 3 + 1]! + 0.2, P[l * 3 + 2]! + 0.2, 0.3 * W);
  }
}
