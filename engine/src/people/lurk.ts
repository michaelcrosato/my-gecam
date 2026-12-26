import { Vector3 } from 'three/webgpu';
import type { Game, Target } from '../contract.ts';
import { eyesOf, lensesOf, playersOf } from '../core/seats.ts';
import type { People } from './index.ts';
import { chestOf, headOf } from './mind.ts';
import type { Person } from './person.ts';
import { J } from './rig.ts';

/** Behind something solid, how far that is from him, and the step to the side from which half of it shows. */
export interface Hide { at: Vector3; out: Vector3 | null; far: number }
export const RAD = Math.PI / 180, wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180, flat = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z), toward = (from: Vector3, to: Vector3) => Math.atan2(to.x - from.x, -(to.z - from.z)) / RAD;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), dir = new Vector3();
/** One of those who may see it: where he looks from, through which camera, and who he is. Without a camera he looks with his own eyes. */
export interface Looker { readonly eye: Vector3; readonly cam: any; readonly who: any }
/** Does a torch burn, or the lamp on a camera? */
const burns = (torch: { on?: boolean; battery?: number } | null | undefined, cam: any): boolean => (!!torch?.on && torch.battery !== 0) || (!!cam?.lamp && (cam.top?.level ?? 1) > 0.05);

/** Whoever is only there when it suits him: knows whether the lens sees him, finds something to stand behind, comes into being and is gone where nobody looks. */
export abstract class Lurker {
  done = false;
  seen = false;
  protected readonly p: Person; protected readonly g: Game; protected readonly people: People;
  /** Whom it is after, or for whom it is there: of several players now this one, now that. */
  protected who: Target;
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
  /** The player it is after, if it is one. */
  protected get player(): any { return playersOf(this.g).find((p) => p === (this.who as unknown) || (p.person ?? p.double) === (this.who as unknown)) ?? null; }
  protected get byPlayer(): boolean { return !!this.player; }
  /** Everybody who might see it: all lenses there are, if it is there for a player, else only the one it is there for. */
  protected get lookers(): readonly Looker[] { return this.byPlayer ? this.everyLens : [{ eye: headOf(this.who, new Vector3()), cam: null, who: null }]; }
  /** All before whom it may not come out of nothing, be gone, or stand somewhere else: those, and the lenses of all who play, for while it hunts an actor somebody films the two of them; and the second pictures in the corners. */
  protected get witnesses(): readonly Looker[] {
    const mind = this.lookers, all = this.everyLens, small = lensesOf(this.g).flatMap((c: any) => c?.insets ?? []); if (mind === all && !small.length) return all;
    return [...new Set([...mind, ...all]), ...small.map((cam) => ({ eye: cam.eye.position, cam, who: null }))];
  }
  /** The lenses of all who play. */
  protected get everyLens(): readonly Looker[] {
    const cams = lensesOf(this.g); if (this.seers?.cams !== cams) { const eyes = eyesOf(this.g), all = playersOf(this.g); this.seers = { cams, list: cams.map((cam, i) => ({ eye: eyes[i]!.position, cam, get who() { return cams.length > 1 ? all[i] : null; } })) }; } return this.seers.list;
  }
  private seers: { cams: unknown; list: readonly Looker[] } | null = null;
  /** Does he carry a light that burns? */
  protected light(): boolean {
    const pl = this.player; if (pl) return burns(pl.torch, pl.cam ?? this.g.cam);
    let on = false; (this.who as any).holding?.()?.traverse?.((o: any) => { if (o.isLamp && o.on && o.level > 0.05) on = true; }); return on;
  }
  /** Where from he looks at it: through his lens, or with his eyes. */
  protected lens(out: Vector3): Vector3 { const pl = this.player; return pl ? out.copy(pl.cam?.position ?? this.g.engine.eye.position) : headOf(this.who, out); }
  /** Is a point in this one's picture, with nothing in between? With `any`: might it be, whatever window he has? */
  protected framed(q: Vector3, l: Looker, any = false): boolean { const cam = l.cam as any, ask = any ? 'maySee' : 'inFrame'; if (typeof cam?.[ask] === 'function') return !!cam[ask](q, { seen: true }); return Math.abs(wrap(toward(l.eye, q) - ((this.who as any).heading ?? 0))) < 45 && this.g.world.sees(l.eye, q); }
  /** Nothing solid between two points; panes of glass do not count. */
  protected through(e: Vector3, q: Vector3): boolean {
    const from = a.copy(e), all = from.distanceTo(q); dir.subVectors(q, from).divideScalar(all || 1); let gone = 0;
    for (let i = 0; i < 5; i++) { const h = this.g.world.ray(from, dir, all - gone - 0.05, { people: false }); if (!h) return true; if (h.surface !== 'glass') return false; gone += h.distance + 0.03; from.addScaledVector(dir, h.distance + 0.03); if (gone > all - 0.06) return true; } return false;
  }
  /** Too dark to be seen there: his own light, good for 18 m on tape, does not reach it, no other lamp shines on it, no night vision. */
  protected gloom(q: Vector3, d: number, l: Looker): boolean { const by = l.who ?? (l.cam ? playersOf(this.g)[0] : null); return this.g.sky.night && !(d < 18 && (by ? burns(by.torch, l.cam) : this.light())) && !(d < 14 && l.cam?.nightShot) && this.people.lightAt(q, l.cam ? l.eye : this.g.engine.eye.position) < 0.7; }
  /** Until the sun stands twelve degrees below the horizon a body is an outline against the sky at least, lamp or no lamp: too dark to be told, but not to come out of nothing. */
  private get dusk(): boolean { return (this.g.sky.sun?.altitude ?? -90) > -12; }
  protected looks(dt: number): void {
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = 0.06; const was = this.seen; this.seen = this.watched = false; if (!this.hidden) {
        this.p.at(J.head, b); this.p.at(J.chest, c);
        const dim = (l: Looker) => this.gloom(c, l.eye.distanceTo(c), l); this.seen = this.lookers.some((l) => !dim(l) && (this.framed(b, l) || this.framed(c, l))); this.watched = this.seen || this.witnesses.some((l) => (this.dusk || !dim(l)) && (this.framed(b, l, true) || this.framed(c, l, true)));
      }
      if (this.seen && !was && this.unseen > 1.5) this.sighted();
    }
    // From far away it bears more.
    if (this.seen) { this.gaze += dt * Math.min(1.2, Math.max(0.35, 8 / this.far)); this.unseen = 0; } else { this.unseen += dt; if (this.unseen > 1.2) this.gaze = Math.max(0, this.gaze - dt * 0.5); }
    this.alone = this.watched ? 0 : this.alone + dt;
  }
  /** Would nobody see a body that stood there: out of everybody's picture whatever window he has, behind something all over, or in the dark? */
  protected covered(q: Vector3): boolean { return this.witnesses.every((l) => this.hides(q, l)); }
  private hides(q: Vector3, l: Looker): boolean { return flat(q, l.eye) >= 3 && (this.shaded(q, l) || this.outside(q, l)); }
  /** Too dark there to make out anybody, also when his light comes a few metres nearer. */
  protected shaded(q: Vector3, l: Looker): boolean { const d = flat(q, l.eye); return d > 6 && this.gloom(b.set(q.x, q.y + 1, q.z), d - 7, l) && !this.dusk; }
  /** Would nobody see it if it stood there from this moment on? Less than `covered`: where it is too dark right now his light may reach it in the next moment, and then it has been standing there. */
  protected secret(q: Vector3): boolean { return this.witnesses.every((l) => (!this.dusk && this.gloom(b.set(q.x, q.y + 1, q.z), l.eye.distanceTo(b), l)) || this.outside(q, l)); }
  /** Is nothing of a body that stands there in his picture, whatever window he has? `half`: how far it reaches to both sides of its middle, with something to spare. */
  protected outside(q: Vector3, l: Looker, half = 0.36): boolean {
    const e = l.eye, d = flat(q, e) || 1, x = -(q.z - e.z) / d, z = (q.x - e.x) / d;
    for (const y of [0.4, 1.1, 1.9]) for (const k of [-half, 0, half]) if (this.framed(b.set(q.x + x * k, q.y + y, q.z + z * k), l, true)) return false; return true;
  }
  protected frighten(k: number): void { const pl = this.player; if (typeof pl?.fear === 'number') pl.fear = Math.max(pl.fear, k); }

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
