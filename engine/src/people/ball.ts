import { Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import type { Body, Layer, Worker } from './body.ts';
import type { BallKey } from './moves/kinds.ts';
import { axisOf, J } from './rig.ts';

type Side = 'left' | 'right';
const BOUNCE = 'ball_bounce', COMES = 0.8;
/** Whoever plays with it. */
interface Player { readonly body: Body; readonly position: Vector3 }
/** Where it goes when it leaves, and who has it then. */
export interface Goal { /** `u`: how much of its way is behind it, 0..1. */ at(out: Vector3, u: number): Vector3; /** Takes it in his hands when it gets there. */ takes?(ball: Object3D): void; /** Seconds until it is to be there, if somebody waits for it. */ in?: number }
const G = 9.81, a = new Vector3(), b = new Vector3(), palm = new Vector3(), along = new Vector3(), whole = new Matrix4(), scale = new Vector3(), dir = new Float64Array(3);

/**
 * A ball in a movement: at which second it is where (`ball` in moves/kinds.ts). Recordings of ball games are of people who play with nothing; here it lies in their hands, falls, bounces, flies from one hand into the other, and leaves
 * when they let go. In a hand it goes with that hand; everything between two moments is a throw as heavy things fly.
 */
export class Ball implements Worker {
  private readonly g: Game; private readonly p: Player; private readonly layer: Layer; private readonly keys: readonly BallKey[]; readonly object: Object3D; private readonly r: number; private readonly goal: Goal | null; private readonly spot: readonly number[] | undefined;
  /** Nobody threw it: it comes from somewhere before him. */ private readonly fresh: boolean;
  private i = 0; private from = new Vector3(); private left = 0; private goes = 0; private readonly was = new Vector3(); private readonly speed = new Vector3(); private known = false; private readonly floor = new Vector3(); private over = false; private flying: { t: number; T: number; from: Vector3 } | null = null; private readonly yaw: number; private readonly start = new Vector3();
  constructor(g: Game, p: Player, layer: Layer, keys: readonly BallKey[], object: Object3D, r: number, goal: Goal | null, spot?: readonly number[], fresh = false) {
    this.g = g; this.p = p; this.layer = layer; this.keys = keys; this.object = object; this.r = r; this.goal = goal; this.spot = spot; this.yaw = p.body.root.rotation.y; this.start.copy(p.position); object.removeFromParent(); g.scene.add(object); this.fresh = fresh && keys[0]![1] === 'comes'; if (this.fresh) object.visible = false;
  }
  busy(): boolean { return false; }
  /** It is in the air, to somebody. */ get flies(): boolean { return !!this.flying; }
  /** Where his hands wait for it. */ waits(out: Vector3): Vector3 { return this.both(this.p.body, out); }
  /** Here it is. */ gets(ball: Object3D): void { ball.visible = true; }
  /** In which hand it is at the end. */
  get hand(): Side | null { const k = this.keys[this.keys.length - 1]![1]; return this.over ? null : k === 'left' ? 'left' : k === 'right' || k === 'both' ? 'right' : null; }
  /** False when it is out of his hands for good. */
  step(dt: number): boolean {
    if (this.over && !this.flying) return false; const t = this.layer.t, K = this.keys; if (t < (K[this.i]?.[0] ?? 0) - 0.5) this.i = 0; // it goes round
    while (this.i + 1 < K.length && t >= K[this.i + 1]![0]) { this.i++; this.left = 0; const k = K[this.i]!; if (k[1] === 'floor') this.bounces(); if (k[1] === 'away') this.leaves(k[2]); this.object.visible = true; }
    const f = this.flying; if (f) { f.t += dt; const u = Math.min(1, f.t / f.T); this.goal!.at(b, u); this.arc(f.from, b, u, f.T); this.goes = 1; if (u >= 1) { this.flying = null; this.goal!.takes?.(this.object); } }
    return true;
  }
  private bounces(): void { const g = this.g as unknown as { assets?: { has(id: string): boolean }; sound: { play?(id: string, o: object): void } }; if (g.assets?.has(BOUNCE)) g.sound.play?.(BOUNCE, { at: this.floor.clone() }); }
  private place(p: Vector3): void { this.object.position.copy(p); this.object.rotation.x += this.goes * 0.12; }
  /** On its way between two places, `u` of `T` seconds gone. */
  private arc(p: Vector3, q: Vector3, u: number, T: number): void { a.lerpVectors(p, q, u); a.y += 0.5 * G * T * T * u * (1 - u); this.place(a); }
  /** In the palm of a hand as it is in this very picture, not in the last one. */
  private hold(w: Body, s: Side, out: Vector3): Vector3 {
    const j = J[`${s}Hand`]!, { P, Q } = w.sk; whole.copy(w.root.matrixWorld).scale(scale.set(...(w.scale as [number, number, number]))); axisOf(Q, j * 4, s === 'left' ? 1 : -1, 0, 0, dir); along.set(dir[0]!, dir[1]!, dir[2]!).transformDirection(whole); axisOf(Q, j * 4, 0, -1, 0, dir); palm.set(dir[0]!, dir[1]!, dir[2]!).transformDirection(whole);
    return out.set(P[j * 3]!, P[j * 3 + 1]!, P[j * 3 + 2]!).applyMatrix4(whole).addScaledVector(along, 0.088).addScaledVector(palm, 0.02 + this.r);
  }
  private both(w: Body, out: Vector3): Vector3 { this.hold(w, 'left', out); this.hold(w, 'right', b); return out.add(b).multiplyScalar(0.5); }
  /** Where it is when it is in his hands as `what` says. */
  private at(w: Body, what: string, out: Vector3): Vector3 { return what === 'both' || what === 'comes' ? this.both(w, out) : this.hold(w, what === 'left' ? 'left' : 'right', out); }
  hands(w: Body): void {
    if (this.over) return; const K = this.keys, k = K[this.i]!, n = K[this.i + 1], t = this.layer.t, held = k[1] === 'left' || k[1] === 'right' || k[1] === 'both' || k[1] === 'comes'; this.goes = 0;
    if (t < k[0]) {
      if (k[1] !== 'comes') { this.at(w, k[1], a); this.place(a); } else if (this.fresh && k[0] - t < COMES) { this.object.visible = true; this.goes = 1; this.arc(palm.set(this.start.x + Math.sin(this.yaw) * 6.5, this.start.y + 1.5, this.start.z + Math.cos(this.yaw) * 6.5).clone(), this.both(w, new Vector3()), 1 - (k[0] - t) / COMES, COMES); }
      return;
    }
    if (k[1] === 'lies') { const [x, y, z] = this.spot ?? [0, 0, 0.4], c = Math.cos(this.yaw), s = Math.sin(this.yaw); a.set(this.start.x + x! * c + z! * s, this.start.y + (y || this.r), this.start.z - x! * s + z! * c); this.place(a); this.was.copy(a); return; }
    if (held) {
      this.at(w, k[1], a); if (this.known) this.speed.lerp(b.subVectors(a, this.was).multiplyScalar(60), 0.5); this.was.copy(a); this.known = true;
      if (n && (n[1] === 'floor' || n[1] === 'left' || n[1] === 'right' || n[1] === 'both')) { // it has to leave this hand so early that it is there in time
        let T: number; if (n[1] === 'floor') { const h = Math.max(0.05, a.y - this.p.position.y - this.r); T = (-2.4 + Math.sqrt(5.76 + 2 * G * h)) / G; } else T = Math.min(0.75, 0.16 + a.distanceTo(this.at(w, n[1], new Vector3())) * 0.42); a.copy(this.was);
        if (t >= n[0] - T || this.left > 0) { if (!this.left) { this.left = Math.max(0.05, n[0] - t); this.from.copy(a); this.floor.set(a.x + this.speed.x * 0.04, this.p.position.y + this.r, a.z + this.speed.z * 0.04); } const u = Math.min(1, 1 - (n[0] - t) / this.left); this.goes = 1; if (n[1] === 'floor') { a.lerpVectors(this.from, this.floor, u); const h = this.from.y - this.floor.y; a.y = this.from.y - h * (0.72 * u + 0.28 * u * u); this.place(a); } else this.arc(this.from, this.at(w, n[1], new Vector3()), u, this.left); return; }
      }
      this.place(a); return;
    }
    if (k[1] === 'floor') { const T = n ? n[0] - k[0] : 0.6, u = Math.min(1, (t - k[0]) / T); this.goes = 1; if (n && n[1] !== 'floor' && n[1] !== 'away') this.arc(this.floor, this.at(w, n[1], new Vector3()), u, T); else this.arc(this.floor, this.floor, u, T); }
  }
  /** Out of his hands: to where it was meant to go, or on as his hand was going. */
  private leaves(speed?: number): void {
    this.over = true; const o = this.object, p = this.was.lengthSq() ? this.was.clone() : o.position.clone(); o.position.copy(p);
    if (this.goal) { this.goal.at(b, 0); const T = this.goal.in ?? flight(p, b, speed); if (this.goal.takes) { this.flying = { t: 0, T, from: p }; return; } const v = b.clone().sub(p).divideScalar(T); v.y += 0.5 * G * T; this.g.world.tumble(o, { mass: 0.5, surface: 'cloth', velocity: v, bounce: 0.72 }); return; }
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), v = speed ? new Vector3(s, 0.22, c).normalize().multiplyScalar(speed) : this.speed.clone(); void c; this.g.world.tumble(o, { mass: 0.5, surface: 'cloth', velocity: v, bounce: 0.72 });
  }
}
/** Seconds from here to there, thrown as one throws to somebody: the further the harder. */
export const flight = (from: Vector3, to: Vector3, speed?: number): number => { const d = Math.hypot(to.x - from.x, to.z - from.z); return Math.min(2.2, Math.max(0.32, d / (speed ?? 6.5 + d * 0.35))); };
