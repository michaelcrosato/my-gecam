import { Vector3 } from 'three/webgpu';
import type { Game, Place, Target } from '../contract.ts';
import { choose, fail, options } from '../core/errors.ts';
import { nearestEye, playersOf } from '../core/seats.ts';
import type { People } from './index.ts';
import { flat, type Hide, type Looker, Lurker, RAD, toward, wrap } from './lurk.ts';
import { standing } from './mind.ts';
import type { Person } from './person.ts';

export interface AppearOptions {
  /** Round whom it shows itself: the player, unless you name somebody else. */
  near?: Target;
  /** Metres from him, at least and at most: 14 and 30; at night, where no lamp shines, nearer: 6 to 15, as far as a torch shows it. When he, or the lens, comes nearer than 0.7 times `from`, it goes. */
  from?: number;
  to?: number;
  /** Seconds it stays once it has been seen; 6. */
  seconds?: number;
  /** Seconds between two appearances, more or less; 30. The first comes after a third of that. */
  every?: number;
  /** Only at these places: the end of a corridor, or `house.windows` as they are, which know their curtains. It steps up from the side. `from` and `to` do not count then, unless you give them. */
  at?: readonly (Place | { readonly at: Vector3 })[];
  /** After so many sightings it stays away for good. */
  times?: number;
}
type Event = 'seen' | 'gone';
/** A place that was named. Of a window also: which way it looks out, and where the curtains leave the widest view of somebody behind it, seen from the left, from straight ahead and from the right. */
interface Spot { at: Vector3; facing: number | null; stands: (Vector3 | null)[]; /** A net hangs across it: nobody can look in unless it is dark outside and light inside. */ net?: boolean }
const a = new Vector3(), b = new Vector3(), c = new Vector3(), dir = new Vector3();
/** Metres from the middle of a body to the end of its shoulders. */
const WIDE = 0.2;
/** Lux in which one can make out something on tape, and in which one can tell what it is. */
const DIM = 0.8, PLAIN = 3;

/** Something harmless that shows itself now and then where the lens can find it, stands there for a moment, and is gone when somebody comes near or looks away. */
export class Appearance extends Lurker {
  state: 'away' | 'waits' | 'shows' | 'goes' = 'away';
  count = 0;
  private readonly o: { from: number; to: number; seconds: number; every: number; times: number }; private readonly spots: Spot[] | null; private readonly calls: [Event, () => void][] = [];
  /** Seconds left: until the next time, of waiting to be found, of standing there. And for which it has been plain to see, has been there, and rests between two ways out. */
  private left: number; private shown = 0; private place: Hide | null = null; private stood = 0; private pause = 0;
  /** Whoever comes nearer than this drives it away, and then it runs. */
  private shy = 0; private runs = false;
  /** Has it been seen this time? And how long it is to stay away afterwards, if somebody has said so. */
  private met = false; private rest: number | null = null;
  /** Among several players: for each time another one of them, whoever comes to its mind. */
  private readonly any: boolean;

  constructor(p: Person, g: Game, people: People, o: AppearOptions) {
    const v = options('person.appear', o as any, { near: 'any?', from: 'positive?', to: 'positive?', seconds: ['positive', 6], every: ['positive', 30], at: 'array?', times: 'positive?' }), who = (v.near ?? (g as any).made?.get('player') ?? { position: g.engine.eye.position }) as any;
    super(p, g, people, who); this.any = v.near === undefined && playersOf(g).length > 1; if (!(who.isObject3D || who.position)) fail('person.appear', '`near` is nobody', 'near: g.player, a person, a vehicle or an object.'); if (who === p) fail('person.appear', `${p.name} cannot appear to himself`, 'near: g.player.');
    const from = v.from ?? (v.at ? 0 : Math.min(14, (v.to ?? 30) * 0.5)), to = v.to ?? (v.at ? 1e9 : Math.max(30, from * 1.6)); if (from >= to) fail('person.appear', `it is to be at least ${from} m away and at most ${to} m`, 'leave room between them: from: 14, to: 30.');
    this.o = { from, to, seconds: v.seconds, every: v.every, times: v.times ?? Infinity }; this.spots = v.at ? v.at.map((q: any) => (q?.at?.isVector3 ? this.window(q) : { at: g.world.point(q), facing: null, stands: [] })) : null; if (this.spots && !this.spots.length) fail('person.appear', 'the list of places is empty', 'at: house.windows, or [house.spots.landing, [4, 2.8, -6]]; without `at` it finds places by itself.');
    this.left = this.rest = v.every * p.rng.range(0.25, 0.4); if (g.time - p.born < 0.1) { this.vanish(); this.rest = null; } else this.state = 'goes'; // whoever has only just been made is not there yet; somebody who stands there goes away first
  }

  // ---------------------------------------------------------------------------------------------- for the game
  on(event: Event, fn: () => void): void { choose('appear.on', 'event', event, { seen: 1, gone: 1 }); if (typeof fn !== 'function') fail('appear.on', 'there is nothing to call', "bigfoot.on('seen', () => dale.say('There! There!'))."); this.calls.push([event, fn]); }
  /** As soon as there is a place for it: not in another half minute. */
  show(): void { this.still('show'); this.done = false; if (this.hidden) this.left = 0; }
  /** Goes, and stays away for so many seconds; without them for good. */
  leave(seconds = Infinity): void { this.still('leave'); if (!(seconds >= 0)) fail('appear.leave', `the time is ${seconds}`, 'give the seconds it stays away, or nothing for ever.'); if (this.hidden) { this.job = null; /* nor may a search that is under way put it there */ this.left = seconds; this.done = seconds === Infinity; } else { this.state = 'goes'; this.trip = null; this.rest = seconds; } }
  private still(what: string): void { if (this.p.mind !== (this as unknown)) fail(`appear.${what}`, `${this.p.name} has been told to do something else since`, 'person.appear() begins anew.'); }
  private tell(event: Event): void { for (const [e, fn] of [...this.calls]) if (e === event) fn(); }

  // ---------------------------------------------------------------------------------------------- as a mind
  get idle(): boolean { return false; }
  end(): void { this.hidden = false; this.p.object.visible = true; this.state = 'away'; this.done = true; this.seen = false; }
  heard(): void {} hurt(): void { if (!this.done && this.p.alive && !this.hidden) { this.state = 'goes'; this.trip = null; } }
  protected override sighted(): void {}
  protected override frighten(): void {}
  /** Not he sees it, but the picture: his own, where each has one. */
  private get his(): Looker { const all = this.lookers; return all.find((l) => l.who && l.who === this.player) ?? all[0]!; }
  protected override get lookers(): readonly Looker[] { return this.everyLens; }
  protected override lens(out: Vector3): Vector3 { return out.copy(this.his.eye); }
  protected override framed(q: Vector3, l: Looker, any = false): boolean { const cam = l.cam as any, ask = any ? 'maySee' : 'inFrame'; return (typeof cam?.[ask] === 'function' ? !!cam[ask](q, { seen: false }) : true) && this.through(l.eye, q); }
  /**
   * Curtains are drawn but not solid. What hangs where the house says (`Veil` in place/buildings/shell.ts), so that a run goes the same way on every machine, whether or not it can ask
   * rays. Reckoned once, when the places are named: what hangs there keeps still.
   */
  private window({ at, facing, pane, veil }: { at: Vector3; facing?: unknown; pane?: Vector3; veil?: { net: boolean; cloth: readonly (readonly number[])[] } }): Spot {
    if (typeof facing !== 'number') return { at: at.clone(), facing: null, stands: [] };
    const W = this.g.world, k = this.p.object.scale.y, fx = Math.sin(facing * RAD), fz = -Math.cos(facing * RAD), near = at.clone().addScaledVector(dir.set(fx, 0, fz), 0.18), q = this.roomy(near) ? near : at;
    /** Does something hang between a point behind the window and one before it? Curtains hang 14 cm inside the middle of the wall. */
    const hidden = (p: Vector3, e: Vector3): boolean => {
      if (!pane || !veil) return false; const deep = (v: Vector3) => (v.x - pane.x) * fx + (v.z - pane.z) * fz + 0.14, t = deep(p) / (deep(p) - deep(e)); if (!(t > 0 && t < 1)) return false;
      const x = (p.x + (e.x - p.x) * t - pane.x) * -fz + (p.z + (e.z - p.z) * t - pane.z) * fx, y = p.y + (e.y - p.y) * t - pane.y; return veil.cloth.some(([from, to, low, high]) => x > from! && x < to! && y > low! && y < high!);
    };
    const stands = [-35, 0, 35].map((turn) => {
      const x = Math.sin((facing + turn) * RAD), z = -Math.cos((facing + turn) * RAD), e = new Vector3(q.x + x * 9, 0, q.z + z * 9), p = new Vector3(); e.y = W.ground(e.x, e.z, q.y + 1).y + 1.55; let best = 0.5, stand: Vector3 | null = null;
      for (const s of [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45]) {
        p.set(q.x - fz * s, q.y, q.z + fx * s); let n = 0; for (const y of [1.15, 1.4, 1.62]) for (const m of [-0.12, 0, 0.12]) if (!hidden(c.set(p.x - z * m, p.y + y * k, p.z + x * m), e)) n++;
        const good = n / 9 - Math.abs(s) * 0.2; if (good > best && (!s || this.roomy(p))) { best = good; stand = p.clone(); } } return stand; });
    return { at: q, facing, net: !!veil?.net, stands };
  }
  /** Which way the lens looks, degrees, half of what it takes in, and half of what the widest window shows. */
  private view(): [number, number, number] { const cam = this.his.cam, q = cam?.quaternion ?? (this.g.engine.eye as any).quaternion, f = q ? dir.set(0, 0, -1).applyQuaternion(q) : null; return [f ? Math.atan2(f.x, -f.z) / RAD : ((this.who as any).heading ?? 0), (cam?.fov ?? 48) / 2, Math.atan((cam as any)?.most?.x ?? 0.8) / RAD]; }
  /** Metres to him, or to a lens, whichever is nearest. */
  private get gap(): number { let far = this.far; for (const l of this.lookers) far = Math.min(far, flat(this.p.position, l.eye)); if (this.any) for (const p of playersOf(this.g)) far = Math.min(far, flat(this.p.position, p.position)); return far; }

  step(dt: number): void {
    const p = this.p; if (this.done || p.helpless || p.riding) return; this.looks(dt); this.searchOn();
    if (this.state === 'away') {
      if ((this.left -= dt) > 0 || this.job) return; if (this.any) { const all = playersOf(this.g).filter((q) => standing(q)); if (all.length) this.who = p.rng.pick(all); } this.job = this.find(); this.then = (h) => { if (!h || !this.unlit(h.at)) { this.left = 1; return; } this.stand(h.at); this.place = h; this.state = 'waits'; this.left = 10; this.shown = this.stood = 0; this.met = this.runs = false; this.unseen = this.alone = 1; p.lookAt(this.people.lensNear(h.at)); }; return;
    }
    this.stood += dt; if (this.seen && this.plain()) this.shown += dt; else if (!this.met && this.unseen > 0.5) this.shown = 0; const close = this.gap < this.shy;
    if (this.state === 'waits') { // there, but nobody has seen it yet: steps out from behind its cover, or stands where he will look next
      if (this.shown > 0.5) { this.state = 'shows'; this.left = this.o.seconds; this.met = true; this.count++; this.tell('seen'); return; }
      if (this.place!.out && !this.trip && this.stood > 0.4) this.trip = p.goTo(this.place!.out, { speed: 1.1, near: 0.08 }); if (!this.trip || this.trip.done) this.turn();
      if (((this.left -= dt) < 0 || close) && this.alone > 0.4 && this.unlit(p.position)) this.away(p.rng.range(2, 5)); if (!close || this.hidden) return; this.state = 'goes'; this.trip = null; this.pause = 0;
    }
    // Looked away, so far that no window shows it any more: it is gone. Only whoever has hardly seen it yet may look twice.
    if (this.alone > (this.shown < 2 && !close ? 2 : 0.4) && this.unlit(p.position)) { const met = this.met; this.met = false; this.away(this.count >= this.o.times ? Infinity : this.rest ?? this.o.every * p.rng.range(0.65, 1.35)); this.rest = null; if (met) this.tell('gone'); return; }
    if (this.state === 'shows') { if (!this.trip || this.trip.done) this.turn(); if ((this.left -= dt) >= 0 && !close) return; this.state = 'goes'; this.trip = null; this.pause = 0; }
    // Somebody comes: it runs, and the first moment nobody sees it it is gone.
    if (close && !this.runs) { this.runs = true; this.trip = null; this.pause = 0; } if ((this.trip && !this.trip.done) || (this.pause -= dt) > 0) return; const e = this.lens(new Vector3()); p.lookAt(null);
    if (this.runs) { this.pause = 0.2; this.trip = p.flee(flat(e, p.position) < this.far ? this.people.lensNear(p.position) : this.who, { until: 60, speed: 5.4 }); p.mood = 'calm'; return; } // faster than the player
    // Its time is up: back behind its cover, or whatever else hides it now, or away from the lens.
    this.pause = 1; const h = this.place, to = h && h.out && flat(h.at, p.position) > 0.15 && this.covered(h.at) ? h.at : this.refuge(p.position); if (to) { this.trip = p.goTo(to, { speed: 1.4, near: 0.1 }); return; }
    const x = p.position.x - e.x, z = p.position.z - e.z, l = (Math.hypot(x, z) || 1) / 7, k = p.rng.range(-0.6, 0.6), on = new Vector3(p.position.x + (x * Math.cos(k) - z * Math.sin(k)) / l, 0, p.position.z + (z * Math.cos(k) + x * Math.sin(k)) / l);
    on.y = this.g.world.ground(on.x, on.z, p.position.y + 1.5).y; this.trip = p.goTo(on, { speed: 1.4, near: 0.6 });
  }
  private away(seconds: number): void { this.vanish(); this.state = 'away'; this.left = seconds; this.place = null; this.done = seconds === Infinity; }
  private turn(): void { const p = this.p, e = nearestEye(this.g, p.position).eye.position, to = Math.atan2(e.x - p.position.x, -(e.z - p.position.z)) / RAD; if (Math.abs(wrap(to - p.heading)) > 25) p.face(to); }
  /** Too dark to be made out. The light he carries himself counts as it shines. */
  protected override gloom(q: Vector3, d: number, l: Looker): boolean { return this.lux(q, d, l) < DIM; }
  private lux(q: Vector3, d: number, l: Looker): number { return !this.g.sky.night || (l.cam?.nightShot && d < 14) ? 1000 : this.people.lightAt(q, l.eye, true) + this.people.carried(q); }
  /** Not only in the picture somewhere, but where one notices it, and in a light in which one can tell what it is. */
  private plain(): boolean {
    const p = this.p.position; return this.lookers.some((l) => { const f = l.cam?.inFrame?.(b.set(p.x, p.y + 1.4 * this.p.object.scale.y, p.z), { seen: false }); if (f === null || (f && Math.max(Math.abs(f.x - 0.5), Math.abs(f.y - 0.5)) > 0.44)) return false; return this.lux(b, l.eye.distanceTo(b), l) >= PLAIN; });
  }
  /** Somewhere beside this place, a few straight steps away, where the lens does not see it. */
  private refuge(q: Vector3): Vector3 | null {
    const W = this.g.world, e = this.his.eye, d = flat(q, e) || 1, x = -(q.z - e.z) / d, z = (q.x - e.x) / d, first = this.p.rng.chance(0.5) ? 1 : -1;
    for (const k of [0.8, 1.2, 1.7, 2.4]) for (const s of [first, -first]) { const g = W.ground(q.x + x * s * k, q.z + z * s * k, q.y + 0.6), to = new Vector3(q.x + x * s * k, g.y, q.z + z * s * k); if (!g.none && Math.abs(g.y - q.y) < 0.5 && this.roomy(to) && W.sees(a.set(q.x, q.y + 0.9, q.z), b.set(to.x, to.y + 0.9, to.z)) && this.covered(to)) return to; }
    return null;
  }
  /**
   * Would nobody see it come into being there, or go? Asked at that very moment: the lens may just be turning that way. Its shoulders have to be out of sight as well as its middle: nobody comes out of
   * nothing beside a thin trunk.
   */
  private unlit(q: Vector3): boolean { return this.witnesses.every((l) => this.shaded(q, l) || this.outside(q, l, WIDE)); }
  /** The ray to this place has met what stands before it anywhere: behind its middle it hides a whole body, not half of one. (x, z): the way the lens at `e` looks there. */
  private tuck(q: Vector3, x: number, z: number, e: Vector3): void {
    const free = (k: number): boolean => this.through(e, b.set(q.x - z * k, q.y + 1.1, q.z + x * k)); let l = 0, r = 0; while (l < 0.7 && !free(-l - 0.1)) l += 0.1; while (r < 0.7 && !free(r + 0.1)) r += 0.1;
    const k = (r - l) / 2; if (!k) return; q.x -= z * k; q.z += x * k; const g = this.g.world.ground(q.x, q.z, q.y + 0.5); if (!g.none) q.y = g.y;
  }

  /** Is it as far from him as it is to be? In the dark it comes as near as a torch reaches. Then `shy` says how near is too near. */
  private fits(q: Vector3, far: number): boolean {
    const { from, to } = this.o, night = this.g.sky.night && !this.spots; if (far >= from && far <= to && (!night || this.people.lightAt(b.set(q.x, q.y + 1.2, q.z), this.his.eye, true) >= PLAIN)) { this.shy = this.spots && !from ? 3 : from * 0.7; return true; }
    if (!night || far < Math.min(from, 6) || far > Math.min(to, 15)) return false; this.shy = Math.min(from, 6) * 0.7; return true;
  }
  /** Where it can stand: half behind something in the picture; or beside the picture, in the open, where the lens will turn sooner or later. */
  private *find(): Generator<undefined, Hide | null> {
    const W = this.g.world, r = this.p.rng, o = this.o, me = this.at(new Vector3()), e = this.lens(new Vector3()), [yaw, wide, out] = this.view(), night = this.g.sky.night, half = night ? Math.min(wide, 15) : wide, v = (this.who as any).velocity, on = new Vector3(e.x + (v?.x ?? 0) * 2.5, e.y, e.z + (v?.z ?? 0) * 2.5), list: { h: Hide; s: number; x: number; z: number; open: boolean }[] = [];
    if (this.spots) {
      const first = r.int(0, this.spots.length - 1); for (let i = 0; i < this.spots.length; i++) {
        yield; const w = this.spots[(first + i) % this.spots.length]; let q = w.at; const far = flat(q, me); if (!this.fits(q, far) || flat(q, e) < 2.5) continue;
        if (w.net && !(night && this.people.lightAt(b.set(q.x, q.y + 1.2, q.z), e, true) >= PLAIN)) continue; if (w.facing !== null) { const turn = wrap(toward(q, e) - w.facing); if (Math.abs(turn) < 90) { const at = Math.abs(turn) < 65 ? w.stands[Math.round(Math.max(-1, Math.min(1, turn / 35))) + 1] : null; if (!at) continue; q = at; } } // curtains drawn, or seen too much from the side
        if (!this.through(e, b.set(q.x, q.y + 1.5, q.z))) continue; if (this.unlit(q)) return { at: q.clone(), out: null, far }; const at = this.refuge(q); if (at) return { at, out: q.clone(), far };
      } return null;
    }
    const least = night ? Math.min(o.from, 6) : o.from;
    for (let i = 0; i < 48; i++) {
      if (i % 8 === 7) yield; const inside = i < 30, angle = yaw + (inside ? ((i - 14.5) / 14.5) * half * 0.85 : (i % 2 ? 1 : -1) * (out + r.range(3, 45))), x = Math.sin(angle * RAD), z = -Math.cos(angle * RAD), d = night && r.chance(0.7) ? r.range(least, Math.min(o.to, 13)) : r.range(o.from, o.to);
      if (inside) { // rather not in the very middle, and still in the picture when he has walked on
        const at = this.behind(e, x, z, o.to + 4, me.y); if (!at) continue; const far = flat(at, me); if (flat(at, e) < least * 0.75 || !this.fits(at, far)) continue;
        list.push({ h: { at, out: null, far }, x, z, open: false, s: Math.abs(Math.abs(wrap(angle - yaw)) / half - 0.45) * 3 + r.range(0, 3) + (Math.abs(wrap(toward(on, at) - yaw)) > half * 0.8 || flat(on, at) < least * 0.75 ? 5 : 0) }); continue;
      }
      const X = me.x + x * d, Z = me.z + z * d, g = W.ground(X, Z, me.y + 4); if (g.none || g.surface === 'water' || g.normal.y < 0.75 || Math.abs(g.y - me.y) > 7) continue; const at = new Vector3(X, g.y, Z); if (flat(at, e) >= least * 0.75 && this.fits(at, d)) list.push({ h: { at, out: null, far: d }, x, z, open: true, s: 2.5 + r.range(0, 4) });
    }
    list.sort((m, n) => m.s - n.s);
    for (const { h, x, z, open } of list.slice(0, 12)) {
      yield; const q = h.at; if (!open) this.tuck(q, x, z, e); if (!this.roomy(q) || !this.unlit(q) || !this.fits(q, h.far)) continue; if (open) { if (this.through(e, b.set(q.x, q.y + 1.6, q.z)) && this.through(e, b.set(q.x, q.y + 0.9, q.z)) && W.path(q, me).length) return h; continue; }
      const side = r.chance(0.5) ? 1 : -1; for (const k of [0.45, 0.65, 0.9, 1.15]) for (const s of [side, -side]) if (!h.out && this.framed(b.set(q.x - z * s * k, q.y + 1.6, q.z + x * s * k), this.his) && this.framed(b.set(q.x - z * s * k, q.y + 1.1, q.z + x * s * k), this.his)) h.out = new Vector3(q.x - z * s * (k + 0.1), q.y, q.z + x * s * (k + 0.1)); if (h.out && W.path(q, me).length) return h;
    }
    return null;
  }
}
