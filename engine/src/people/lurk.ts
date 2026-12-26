import { Vector3 } from 'three/webgpu';
import type { Game, Target } from '../contract.ts';
import type { People } from './index.ts';
import { chestOf, headOf } from './mind.ts';
import type { Person } from './person.ts';
import { J } from './rig.ts';

/** Behind something solid, how far that is from him, and the step to the side from which half of it shows. */
export interface Hide { at: Vector3; out: Vector3 | null; far: number }
export const RAD = Math.PI / 180, wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180, flat = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z), toward = (from: Vector3, to: Vector3) => Math.atan2(to.x - from.x, -(to.z - from.z)) / RAD;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), eye = new Vector3(), dir = new Vector3();

/** Whoever is only there when it suits him: knows whether the lens sees him, finds something to stand behind, comes into being and is gone where nobody looks. */
export abstract class Lurker {
  done = false;
  seen = false;
  protected readonly p: Person; protected readonly g: Game; protected readonly people: People; protected readonly who: Target;
  /** Nobody can see it, because it is not there. */
  protected hidden = false; protected lookIn = 0;
  /** Seconds it has been looked at, and not; and for how long nobody can have seen it, whatever window he has: only then it may be gone. */
  protected gaze = 0; protected unseen = 9; protected alone = 9;
  /** Might it be in somebody's picture right now? `seen` is a rule of the game and means a 4:3 one. */
  private watched = false;
  protected trip: { done: boolean } | null = null;
  /** The search for a place that is under way, and what comes of it. */
  protected job: Generator<undefined, Hide | null> | null = null; protected then: (h: Hide | null) => void = () => undefined;
  constructor(p: Person, g: Game, people: People, who: Target) { this.p = p; this.g = g; this.people = people; this.who = who; }
  /** Somebody has just caught sight of it. */
  protected abstract sighted(): void;

  protected at(out: Vector3): Vector3 { const t = this.who as any; return t.isObject3D ? t.getWorldPosition(out) : out.copy(t.position); }
  protected get far(): number { return flat(this.p.position, this.at(a)); }
  protected get player(): any { return (this.g as any).made?.get('player') ?? null; }
  protected get byPlayer(): boolean { const pl = this.player; return !!pl && (this.who === pl || (this.who as any) === pl.person); }
  /** Does he carry a light that burns? */
  protected light(): boolean {
    const cam = this.g.cam as any; if (this.byPlayer) { const q = this.player.torch; return (!!q?.on && q.battery !== 0) || (!!cam?.lamp && (cam.top?.level ?? 1) > 0.05); }
    let on = false; (this.who as any).holding?.()?.traverse?.((o: any) => { if (o.isLamp && o.on && o.level > 0.05) on = true; }); return on;
  }
  /** Where from it is looked at: the lens, or the eyes of whoever it is there for. */
  protected lens(out: Vector3): Vector3 { return this.byPlayer ? out.copy(this.g.engine.eye.position) : headOf(this.who, out); }
  /** Is a point in his picture, with nothing in between? With `any`: might it be in anybody's, whatever window he has? */
  protected framed(q: Vector3, e: Vector3, any = false): boolean { const cam = this.g.cam as any, ask = any ? 'maySee' : 'inFrame'; if (this.byPlayer && typeof cam?.[ask] === 'function') return !!cam[ask](q, { seen: true }); return Math.abs(wrap(toward(e, q) - ((this.who as any).heading ?? 0))) < 45 && this.g.world.sees(e, q); }
  /** Nothing solid between two points; panes of glass do not count. */
  protected through(e: Vector3, q: Vector3): boolean {
    const from = a.copy(e), all = from.distanceTo(q); dir.subVectors(q, from).divideScalar(all || 1); let gone = 0;
    for (let i = 0; i < 5; i++) { const h = this.g.world.ray(from, dir, all - gone - 0.05, { people: false }); if (!h) return true; if (h.surface !== 'glass') return false; gone += h.distance + 0.03; from.addScaledVector(dir, h.distance + 0.03); if (gone > all - 0.06) return true; } return false;
  }
  /** Too dark to be seen there: his own light, good for 18 m on tape, does not reach it, no other lamp shines on it, no night vision. */
  protected gloom(q: Vector3, d: number): boolean { const cam = this.g.cam as any; return this.g.sky.night && !(d < 18 && this.light()) && !(d < 14 && this.byPlayer && cam?.nightShot) && this.people.lightAt(q, this.g.engine.eye.position) < 0.7; }
  /** Until the sun stands twelve degrees below the horizon a body is an outline against the sky at least, lamp or no lamp: too dark to be told, but not to come out of nothing. */
  private get dusk(): boolean { return (this.g.sky.sun?.altitude ?? -90) > -12; }
  protected looks(dt: number): void {
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = 0.06; const was = this.seen; if (this.hidden) this.seen = this.watched = false; else { const e = this.lens(eye); this.p.at(J.head, b); this.p.at(J.chest, c); const lit = !this.gloom(c, e.distanceTo(c)); this.seen = lit && (this.framed(b, e) || this.framed(c, e)); this.watched = this.seen || ((lit || this.dusk) && (this.framed(b, e, true) || this.framed(c, e, true))); }
      if (this.seen && !was && this.unseen > 1.5) this.sighted();
    }
    // From far away it bears more.
    if (this.seen) { this.gaze += dt * Math.min(1.2, Math.max(0.35, 8 / this.far)); this.unseen = 0; } else { this.unseen += dt; if (this.unseen > 1.2) this.gaze = Math.max(0, this.gaze - dt * 0.5); }
    this.alone = this.watched ? 0 : this.alone + dt;
  }
  /** Would nobody see a body that stood there: out of anybody's picture, behind something all over, or in the dark? */
  protected covered(q: Vector3): boolean {
    const e = this.lens(eye), d = flat(q, e); if (d < 3) return false; if (d > 6 && this.gloom(b.set(q.x, q.y + 1, q.z), d - 7) && !this.dusk) return true; const x = -(q.z - e.z) / d, z = (q.x - e.x) / d;
    for (const y of [0.4, 1.1, 1.9]) for (const k of [-0.36, 0, 0.36]) if (this.framed(b.set(q.x + x * k, q.y + y, q.z + z * k), e, true)) return false; return true;
  }
  protected frighten(k: number): void { const pl = this.player; if (this.byPlayer && typeof pl.fear === 'number') pl.fear = Math.max(pl.fear, k); }

  /** One more step of the search: it takes some twelve, a little work in each. */
  protected searchOn(): void { if (!this.job) return; const r = this.job.next(); if (r.done) { this.job = null; this.then(r.value); } }
  /** Where one would stand behind whatever is in that direction: a ray finds its front, one from beyond it its back. Null where there is nothing, or no ground. */
  protected behind(e: Vector3, x: number, z: number, reach: number, level: number): Vector3 | null {
    const W = this.g.world, front = W.ray(e, dir.set(x, 0, z), reach, { people: false }); if (!front || front.distance < 2 || front.normal.y > 0.4) return null;
    const beyond = front.distance + 3, back = W.ray(a.copy(e).addScaledVector(dir, beyond), b.copy(dir).negate(), 3, { people: false }); if (!back || back.distance < 0.6) return null;
    const k = beyond - back.distance + 0.42, g = W.ground(e.x + x * k, e.z + z * k, front.point.y + 0.5); return g.none || g.surface === 'water' || g.normal.y < 0.7 || Math.abs(g.y - level) > 7 ? null : new Vector3(e.x + x * k, g.y, e.z + z * k);
  }
  /** Is there room for a body? */
  protected roomy(q: Vector3): boolean { const W = this.g.world, y = q.y + 0.9; return W.sees(a.set(q.x - 0.3, y, q.z), b.set(q.x + 0.3, y, q.z)) && W.sees(a.set(q.x, y, q.z - 0.3), b.set(q.x, y, q.z + 0.3)); }

  protected vanish(): void { this.hidden = true; this.seen = false; this.gaze = 0; this.trip = null; this.p.stop(); this.p.velocity.set(0, 0, 0); this.p.object.visible = false; }
  /** Stands there from one moment to the next, which nobody can see. */
  protected stand(at: Vector3): void { const p = this.p; p.stop(); p.position.copy(at); p.velocity.set(0, 0, 0); p.heading = toward(at, this.at(a)); p.object.visible = true; this.hidden = false; this.trip = null; }
}
