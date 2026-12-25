import { Vector3 } from 'three/webgpu';
import type { Game, Playing, Stalk, Target } from '../contract.ts';
import { choose, fail, options } from '../core/errors.ts';
import type { People } from './index.ts';
import { chestOf, headOf } from './mind.ts';
import type { Person } from './person.ts';
import { J } from './rig.ts';

export interface StalkOptions {
  /** 0..1, usually 0.5. How long it only follows and watches before it comes out: 20 s at 0, a minute at 0.5, 100 s at 1; and how long it bears being looked at from near by: 1.2 s, 2.6 s, 4 s at the end, twice that at first, and three times that from 23 m. Running within its hearing uses its patience up three times as fast. */
  patience?: number;
  /** What being looked at does. 'freezes', the usual: it stands still as long as it is looked at, and charges when that takes too long. 'flees': one look drives it off, and light on it even stops a charge. 'charges': whoever looks at it for half a second has it coming. */
  nerve?: 'freezes' | 'flees' | 'charges';
  /** Metres from which it charges; 7. */
  near?: number;
  /** Seconds between two approaches, more or less; 25. In long darkness, and while he runs about, half as many. 0: begins at once, from where it stands. */
  rest?: number;
  /** Metres at which it has caught somebody; 1.2. */
  catches?: number;
  /** Metres per second in a charge; 4.8. The player runs 4.6, slower once he is out of breath. */
  speed?: number;
}
type Event = 'seen' | 'near' | 'hunt' | 'lost' | 'caught';
/** Behind something solid, how far that is from him, and the step to the side from which half of it shows. */
interface Hide { at: Vector3; out: Vector3 | null; far: number }

/** How far steps carry on different ground. */
const LOUD: Record<string, number> = { leaves: 1.5, gravel: 1.4, glass: 1.6, water: 1.5, metal: 1.4, wood: 1.2, snow: 0.9, mud: 0.9, dirt: 0.8, grass: 0.75, sand: 0.6, carpet: 0.45, cloth: 0.45 };
const SOUNDS = ['twig_snap', 'branch_snap', 'crawl_brush', 'creature_growl', 'creature_breath', 'creature_scream'];
const RAD = Math.PI / 180, wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180, flat = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z), toward = (from: Vector3, to: Vector3) => Math.atan2(to.x - from.x, -(to.z - from.z)) / RAD;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), eye = new Vector3(), dir = new Vector3();

/** Something that hunts in the dark: comes nearer from cover to cover, stands still when it is looked at, loses the trail, comes back. */
export class Stalker implements Stalk {
  state: Stalk['state'] = 'away';
  done = false;
  seen = false;
  private readonly p: Person; private readonly g: Game; private readonly people: People; private readonly who: Target;
  private readonly o: Required<StalkOptions>;
  private clock = 0; private senseIn: number; private lookIn = 0; private turnIn = 0;
  /** Nobody can see it, because it is not there. */
  private hidden = false;
  /** Seconds left: until the next approach, behind this cover, of the search. And of its patience in this approach. */
  private left = 0; private will = 0;
  /** Comes into being only to charge. */
  private eager = false; private closed = false;
  private place: Hide | null = null; private trip: { done: boolean } | null = null; private pace = 1.6;
  /** Seconds since it last knew where he is, where that was, and where it runs. */
  private trace = 0; private readonly known = new Vector3(); private readonly aim = { position: new Vector3() }; private miss = 0;
  /** Seconds he has been without a light, and has stood still. */
  private dark = 0; private hush = 0; private runs = false;
  /** Seconds it has been looked at, and not. */
  private gaze = 0; private unseen = 9; private startled = false;
  private show = Infinity; private out = false; private glimpse = 5;
  private warned = -99; private wind = 0; private hunted = 0; private angry = false;
  /** The search for cover that is under way, and what comes of it. */
  private job: Generator<undefined, Hide | null> | null = null; private then: (h: Hide | null) => void = () => undefined;
  private readonly passes: Vector3[] = []; private breath: Playing | null = null; private readonly calls: [Event, () => void][] = [];

  constructor(p: Person, g: Game, people: People, who: Target, o: StalkOptions) {
    const v = options('person.stalk', o as any, { patience: ['number', 0.5], nerve: ['freezes|flees|charges', 'freezes'], near: ['positive', 7], rest: ['number', 25], catches: ['positive', 1.2], speed: ['positive', 4.8] }), t = who as any;
    if (!t || !(t.isObject3D || t.position)) fail('person.stalk', 'there is nobody to hunt', 'creature.stalk(g.player), or a person made before this call.'); if (t === p) fail('person.stalk', `${p.name} cannot hunt himself`, 'creature.stalk(g.player).');
    if (v.catches >= v.near) fail('person.stalk', `it charges from ${v.near} m but catches at ${v.catches} m`, 'leave room between them: near: 7, catches: 1.2.');
    this.p = p; this.g = g; this.people = people; this.who = who; this.o = { ...v, patience: Math.min(1, Math.max(0, v.patience)), rest: Math.max(0, v.rest) }; this.senseIn = p.rng.range(0, 0.1);
    const A = (g as any).assets; for (const id of SOUNDS) if (A?.source.items[id] && (p.voice === 'none' || !/^creature/.test(id))) { A.used.add(id); if (!A.has(id)) void A.load(id).catch(() => undefined); }
    // Whoever has only just been made is not there yet. Something that has been standing there goes away first.
    if (this.o.rest <= 0) this.begin(); else { this.left = this.o.rest * p.rng.range(0.35, 0.6); if (g.time - p.born < 0.1) this.vanish(); }
  }

  // ---------------------------------------------------------------------------------------------- for the game
  get distance(): number { return this.hidden ? Infinity : this.far; }
  on(event: Event, fn: () => void): void { choose('stalk.on', 'event', event, { seen: 1, near: 1, hunt: 1, lost: 1, caught: 1 }); if (typeof fn !== 'function') fail('stalk.on', 'there is nothing to call', "hunt.on('caught', () => g.end({ won: false }))."); this.calls.push([event, fn]); }
  charge(): void { this.still('charge'); this.done = false; if (this.hidden) { this.eager = true; this.left = 0; } else if (this.state !== 'hunts') this.attack(false); }
  leave(seconds?: number): void {
    this.still('leave'); if (seconds !== undefined && !(seconds >= 0)) fail('stalk.leave', `the time is ${seconds}`, 'give the seconds it stays away, or nothing for the usual ones.');
    this.done = false; this.eager = false; this.state = 'away'; this.left = seconds ?? this.o.rest * this.p.rng.range(0.75, 1.25); this.angry = false; this.place = null; this.trip = null; this.startled = false; this.passes.length = 0; this.job = null;
  }
  /** It must still be about it. */
  private still(what: string): void { if (this.p.mind !== this) fail(`stalk.${what}`, `${this.p.name} is no longer hunting: something else was asked of it since, or it is dead`, 'creature.stalk(g.player) begins a new hunt.'); }
  /** Whether the hunt goes on as before: a game may send it off from within. */
  private tell(event: Event): boolean { const was = this.state; for (const [e, fn] of [...this.calls]) if (e === event) fn(); return !this.done && this.state === was && this.p.mind === this; }

  // ---------------------------------------------------------------------------------------------- as a mind
  end(): void { this.hidden = false; this.p.object.visible = true; this.state = 'away'; this.done = true; this.seen = false; this.breath?.stop(0.6); this.breath = null; }
  /** Any other sound: a stone, a shot, a door. While it does not know better it goes and looks there. */
  heard(at: Vector3, loud: number, what: string): void {
    if (what === 'step' || this.done) return; if (this.hidden) { this.left -= loud * 8; return; }
    if (this.trace > 0.8 && !this.seen && this.wind <= 0 && this.state !== 'away') { const lost = this.state !== 'searches'; this.known.copy(at); this.search(); if (lost) this.tell('lost'); }
  }
  hurt(from: Vector3 | undefined): void { if (this.done || !this.p.alive) return; if (from) this.known.copy(from); if (this.o.nerve === 'flees' || this.p.health < 45) this.leave(this.o.rest * 1.6); else if (this.state !== 'hunts') this.attack(false); }

  step(dt: number): void {
    this.clock += dt; const p = this.p; if (this.done || p.helpless || p.riding) return;
    if ((this.who as any).alive === false) { if (this.state !== 'away') this.leave(0); this.left = 1; }
    this.sense(dt); this.looks(dt); if (this.done) return; if (!this.hidden) this.breathes(); if (this.job) { const r = this.job.next(); if (r.done) { this.job = null; this.then(r.value); } }
    if (this.state === 'away') return this.away(dt); if (this.state === 'hunts') return this.hunts(dt);
    if (this.seen || this.startled) return this.stared(); if (this.state === 'searches') return this.searches(dt);
    this.will -= dt * (this.runs ? 3 : 1) * (this.dark > 12 ? 1.5 : 1); const d = this.far, near = this.o.near;
    if (this.trace > 7 + 4 * this.o.patience) { this.search(); this.tell('lost'); return; }
    if (d < near * 1.25 && !this.closed) { this.closed = true; this.frighten(0.5); if (!this.tell('near')) return; }
    // Its patience is at an end, and it has come near or cannot come any nearer; or he stumbles over it.
    if (this.will < 0 && (d < near * 1.25 || (this.will < -14 && d < 34))) return this.attack(false); if (d < Math.min(3, near * 0.5) && this.state === 'watches') return this.o.nerve === 'flees' ? this.leave() : this.attack(false);
    // At first it keeps its distance, and stands beside a tree ahead of somebody who walks with a light: where that does not reach yet.
    if ((this.glimpse -= dt) < 0 && !this.job && this.early) { this.glimpse = p.rng.range(8, 16); if (this.unseen > 6 && this.dark < 1 && this.hush < 1) this.look(p.rng.range(25, 30), true, true, (h) => { if (!h || this.seen || !this.covered(h.at) || !this.covered(p.position)) return; this.appear(h); if (h.out) p.position.copy(h.out); this.left = p.rng.range(12, 18); }); }
    if (this.state === 'nears') this.nears(dt, d); else this.watches(dt, d);
  }

  // ---------------------------------------------------------------------------------------------- senses
  private at(out: Vector3): Vector3 { const t = this.who as any; return t.isObject3D ? t.getWorldPosition(out) : out.copy(t.position); }
  /** The first part of an approach: follows and shows itself. After that it closes in. */
  private get early(): boolean { return this.will > 0.5 * (20 + 80 * this.o.patience); }
  private get far(): number { return flat(this.p.position, this.at(a)); }
  private get player(): any { return (this.g as any).made?.get('player') ?? null; }
  private get byPlayer(): boolean { const pl = this.player; return !!pl && (this.who === pl || (this.who as any) === pl.person); }
  /** Does he carry a light that burns? */
  private light(): boolean {
    const cam = this.g.cam as any; if (this.byPlayer) { const q = this.player.torch; return (!!q?.on && q.battery !== 0) || (!!cam?.lamp && (cam.top?.level ?? 1) > 0.05); }
    let on = false; (this.who as any).holding?.()?.traverse?.((o: any) => { if (o.isLamp && o.on && o.level > 0.05) on = true; }); return on;
  }
  private sense(dt: number): void {
    const t = this.who as any, v = t.speed ?? 0, lit = this.light(); this.trace += dt; this.hush = v < 0.35 ? this.hush + dt : 0; this.dark = lit ? 0 : this.dark + dt;
    if ((this.senseIn -= dt) > 0) return; this.senseIn = 0.12; const p = this.p, me = this.at(a), d = flat(me, p.position), low = !!t.crouching;
    const ground = t.surface ?? this.g.world.ground(me.x, me.z, me.y + 0.5).surface, loud = v < 0.35 ? 0 : t.vehicle ? 40 : (low ? 2.6 : v > 3 ? 26 : 10) * (LOUD[ground] ?? 1); this.runs = v > 3 && (this.hidden || d < loud); if (this.hidden) return;
    let knows = d < loud || d < 1.1;
    if (!knows) { // a light is seen from far away; a dark body only from near by, and hardly when it keeps still
      headOf(this.who, eye); const lux = this.people.lightAt(eye), far = lit ? 60 : Math.min(70, 2.5 + lux * 14) * (low ? 0.6 : 1) * (v > 3 ? 1.35 : v < 0.35 ? 0.5 : 1); if (lux > 2) this.dark = 0;
      knows = (lit && d < 10) || (d < far && this.peeps(eye, chestOf(this.who, c)));
    }
    if (knows) { this.trace = 0; this.at(this.known); }
  }
  /** Does it see one of two points, straight on or with its head out on either side of what it stands behind? */
  private peeps(x: Vector3, y: Vector3): boolean {
    const W = this.g.world; this.p.eye(b); if (W.sees(b, x) || W.sees(b, y)) return true; if (this.state === 'hunts') return false; const d = flat(b, x) || 1;
    for (const k of [0.9, -0.9]) if (W.sees(dir.set(b.x - ((x.z - b.z) / d) * k, b.y, b.z + ((x.x - b.x) / d) * k), x)) return true; return false;
  }
  /** Where from it is looked at: the lens, or the eyes of whoever it hunts. */
  private lens(out: Vector3): Vector3 { return this.byPlayer ? out.copy(this.g.engine.eye.position) : headOf(this.who, out); }
  /** Is a point in his picture, with nothing in between? */
  private framed(q: Vector3, e: Vector3): boolean { const cam = this.g.cam as any; if (this.byPlayer && typeof cam?.inFrame === 'function') return !!cam.inFrame(q, { seen: true }); return Math.abs(wrap(toward(e, q) - ((this.who as any).heading ?? 0))) < 45 && this.g.world.sees(e, q); }
  /** Too dark to be seen there: his own light, good for 18 m on tape, does not reach it, no other lamp shines on it, no night vision. */
  private gloom(q: Vector3, d: number): boolean { const cam = this.g.cam as any; return this.g.sky.night && !(d < 18 && this.light()) && !(d < 14 && this.byPlayer && cam?.nightShot) && this.people.lightAt(q, this.g.engine.eye.position) < 0.7; }
  private looks(dt: number): void {
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = 0.06; const was = this.seen; if (this.hidden) this.seen = false; else { const e = this.lens(eye); this.p.at(J.head, b); this.p.at(J.chest, c); this.seen = !this.gloom(c, e.distanceTo(c)) && (this.framed(b, e) || this.framed(c, e)); }
      if (this.seen && !was && this.unseen > 1.5) { this.frighten(0.65); this.unseen = 0; this.tell('seen'); }
    }
    // From far away it bears more.
    if (this.seen) { this.gaze += dt * Math.min(1.2, Math.max(0.35, 8 / this.far)); this.unseen = 0; } else { this.unseen += dt; if (this.unseen > 1.2) this.gaze = Math.max(0, this.gaze - dt * 0.5); }
  }
  /** Would nobody see a body that stood there: out of the picture, or behind something all over? */
  private covered(q: Vector3): boolean {
    const e = this.lens(eye), d = flat(q, e); if (d < 3) return false; if (d > 6 && this.gloom(b.set(q.x, q.y + 1, q.z), d - 7)) return true; const x = -(q.z - e.z) / d, z = (q.x - e.x) / d;
    for (const y of [0.4, 1.1, 1.9]) for (const k of [-0.36, 0, 0.36]) if (this.framed(b.set(q.x + x * k, q.y + y, q.z + z * k), e)) return false; return true;
  }
  private frighten(k: number): void { const pl = this.player; if (this.byPlayer && typeof pl.fear === 'number') pl.fear = Math.max(pl.fear, k); }

  // ---------------------------------------------------------------------------------------------- cover
  /**
   * What he cannot see behind: a fan of rays from his eye finds the fronts of trunks, walls and wrecks, a ray from beyond each of them its back.
   * `fresh`: where it can come into being, and `bold` with it: ahead of him; otherwise where it can walk to from here. Ways are looked for from there: a place that is shut in shows that at once.
   * It takes some twelve steps, a little work in each.
   */
  private look(ring: number, fresh: boolean, bold: boolean, then: (h: Hide | null) => void): void { this.job = this.seek(ring, fresh, bold); this.then = then; }
  private *seek(ring: number, fresh: boolean, bold: boolean): Generator<undefined, Hide | null> {
    const p = this.p, W = this.g.world, r = p.rng, me = this.at(new Vector3()), t = this.who as any, e = this.lens(new Vector3()), look = t.heading ?? 0, here = p.position, list: { h: Hide; s: number; x: number; z: number }[] = [], reach = Math.max(ring * 1.5, 9), first = r.range(0, 360);
    if (flat(e, me) > 6) headOf(this.who, e); const mine = toward(me, here), vx = t.velocity?.x ?? 0, vz = t.velocity?.z ?? 0;
    for (let i = 0; i < 40; i++) {
      if (i % 8 === 7) yield; const angle = fresh && bold ? look + (i - 19.5) * 0.75 + r.range(-0.3, 0.3) : first + i * 9 + r.range(-3, 3), x = Math.sin(angle * RAD), z = -Math.cos(angle * RAD), front = W.ray(e, dir.set(x, 0, z), reach, { people: false }); if (!front || front.distance < 2 || front.normal.y > 0.4) continue;
      const beyond = front.distance + 3, back = W.ray(a.copy(e).addScaledVector(dir, beyond), b.copy(dir).negate(), 3, { people: false }); if (!back || back.distance < 0.6) continue;
      const k = beyond - back.distance + 0.42, g = W.ground(e.x + x * k, e.z + z * k, front.point.y + 0.5); if (g.none || g.surface === 'water' || g.normal.y < 0.7 || Math.abs(g.y - me.y) > 7) continue;
      // At the right distance from where he will be by the time it gets there; not across his path; in front of him only when it means to be seen.
      const at = new Vector3(e.x + x * k, g.y, e.z + z * k), far = flat(at, me), off = Math.abs(wrap(angle - look)), T = fresh ? 1.5 : Math.min(7, flat(here, at) / 2.4); let s = Math.abs(Math.hypot(at.x - me.x - vx * T, at.z - me.z - vz * T) - ring) * 0.8 + r.range(0, 2.5) + (off < 34 ? (bold ? off * 0.15 - 6 : 7) : off < 55 ? 1 : bold ? 4 : 0);
      if (!fresh) s += Math.abs(wrap(angle - mine)) * 0.035 + flat(here, at) * 0.1; if (this.g.sky.night && this.people.lightAt(b.set(at.x, g.y + 1, at.z)) > 2) s += 4; list.push({ h: { at, out: null, far }, s, x, z });
    }
    list.sort((m, n) => m.s - n.s);
    for (const { h, x, z } of list.slice(0, 7)) {
      yield; const q = h.at, y = q.y + 0.9; if (!W.sees(a.set(q.x - 0.3, y, q.z), b.set(q.x + 0.3, y, q.z)) || !W.sees(a.set(q.x, y, q.z - 0.3), b.set(q.x, y, q.z + 0.3))) continue;
      if (fresh) { if (!this.covered(q) || !W.path(q, me).length) continue; } else { let l = 0, from = q; for (const w of W.path(q, here)) { l += from.distanceTo(w); from = w; } if (from === q || from.distanceTo(here) > 1 || l > flat(here, q) * 2 + 10) continue; }
      const side = r.chance(0.5) ? 1 : -1; for (const k of [0.3, 0.5, 0.75, 1.05]) for (const s of [side, -side]) if (!h.out && W.sees(e, a.set(q.x - z * s * k, q.y + 1.45, q.z + x * s * k))) h.out = new Vector3(a.x, q.y, a.z); return h;
    }
    return null;
  }
  /** Nothing to hide behind but the night. */
  private open(ring: number): Hide | null {
    if (!this.g.sky.night) return null; const W = this.g.world, me = this.at(a), h = (toward(me, this.p.position) + this.p.rng.range(-40, 40)) * RAD, x = me.x + Math.sin(h) * ring, z = me.z - Math.cos(h) * ring, y = me.y, g = W.ground(x, z, y + 2), at = new Vector3(x, g.y, z);
    return !g.none && Math.abs(g.y - y) < 5 && W.path(at, this.p.position).length ? { at, out: null, far: ring } : null;
  }

  // ---------------------------------------------------------------------------------------------- coming and going
  private vanish(): void { this.hidden = true; this.seen = false; this.gaze = 0; this.trip = null; this.p.stop(); this.p.velocity.set(0, 0, 0); this.p.object.visible = false; this.breath?.stop(0.8); this.breath = null; }
  /** Stands there from one moment to the next, which nobody can see. */
  private appear(h: Hide): void { const p = this.p; p.stop(); p.position.copy(h.at); p.velocity.set(0, 0, 0); p.heading = toward(h.at, this.at(a)); p.object.visible = true; this.hidden = false; this.trip = null; this.place = h; this.show = Infinity; this.state = 'watches'; }
  /** From where it stands. */
  private begin(): void {
    this.state = this.place ? 'watches' : 'nears'; this.left = this.place ? this.p.rng.range(2, 5) : 0; this.will = 20 + 80 * this.o.patience; this.closed = false; this.startled = false; this.gaze = 0; this.unseen = 9; this.trace = 0; this.at(this.known); this.angry = false;
    if (this.dark > 3 && this.hush > 3) { const r = this.p.rng, h = r.range(0, 6.28), d = r.range(2, 9) * Math.max(0.3, 1 - this.dark / 90); this.known.x += Math.sin(h) * d; this.known.z += Math.cos(h) * d; } // about there, somewhere in the dark
  }
  private away(dt: number): void {
    const p = this.p; if (!this.hidden) { // on its way out, and gone as soon as nobody sees it
      const d = this.far; if (this.unseen > 0.4 && (d > 32 || (d > 9 && this.covered(p.position)))) this.vanish(); else if (!this.trip || this.trip.done) { this.trip = p.flee({ position: this.at(new Vector3()) }, { until: 55 }); p.mood = 'calm'; } return;
    }
    if ((this.left -= dt * (this.dark > 10 || this.runs ? 2 : 1)) > 0 || this.job) return;
    const come = (h: Hide | null) => { if (!h || !this.covered(h.at)) { this.left = 1; return; } this.appear(h); this.begin(); if (this.eager) { this.eager = false; this.attack(false); } else if (p.rng.chance(0.6)) this.sound('branch_snap', 1.1); };
    this.look(this.eager ? this.o.near * 2.2 : this.dark > 10 ? 14 : 24, true, false, (h) => (h ? come(h) : this.look(9, true, false, come)));
  }
  /** The next cover, nearer by a quarter; by half in long darkness. */
  private next(): void {
    const r = this.p.rng, near = this.o.near, ring = this.will < 0 ? near : Math.max(this.early && this.dark < 12 ? near * 1.8 : near, Math.min(24, this.far * (this.dark > 12 ? 0.55 : r.range(0.62, 0.76)))), bold = r.chance(0.35);
    this.state = 'nears'; this.place = null; this.trip = null; this.left = 2.5; this.pace = r.range(1.5, 2.5); this.show = Infinity; this.out = false; this.look(ring, false, bold, (h) => { this.place = (!h || h.far > ring + 5 ? this.open(ring) : null) ?? h; });
  }
  private nears(dt: number, d: number): void {
    const p = this.p, v = (this.who as any).speed ?? 0, h = this.place; if (d > 45 && this.unseen > 1) { this.state = 'away'; this.left = 3; this.vanish(); return; } // left behind: comes from somewhere else
    if (!h) { this.turn(dt); if (!this.job && (this.left -= dt) <= 0) this.next(); return; }
    // Walks when he walks, and stops a little after him: one step too many. In the dark, or when that takes too long, it comes all the same.
    if (this.hush > 0.6 && this.hush < 5 + 4 * this.o.patience && this.dark < 6 && this.will > 0) { if (this.trip) { p.stop(); this.trip = null; } this.turn(dt); return; }
    if (!this.trip) this.trip = p.goTo(h.at, { speed: v > 1 ? Math.min(4.2, Math.max(this.pace, v + (d > h.far + 5 ? 1.4 : 0.6))) : this.hush < 0.6 ? this.pace : 1.1, near: 0.3 });
    if (this.trip.done) { this.trip = null; const r = p.rng; this.state = 'watches'; this.left = r.range(3.5, 9) * (0.6 + 0.8 * this.o.patience); this.show = h.out && r.chance(0.65) ? r.range(0.8, 3.5) : Infinity; this.out = false; if (r.chance(0.35)) this.sound('twig_snap', 0.9); }
  }
  /** Behind its cover, eyes on him; now and then half of it shows for a second. At the last one it stays until its patience is over. */
  private watches(dt: number, d: number): void {
    const p = this.p, h = this.place!; this.show -= dt; if (d > h.far + 7) return this.next(); if (d > this.o.near * 1.4 && (this.left -= dt * (this.dark > 12 ? 1.6 : 1)) <= 0) return this.next();
    if (h.out && this.show <= 0 && !this.out) { this.out = true; this.trip = p.goTo(h.out, { speed: 1.2, near: 0.1 }); } else if (this.out && this.show < -1.8) { this.out = false; this.show = p.rng.range(6, 14); this.trip = p.goTo(h.at, { speed: 1.6, near: 0.12 }); }
    if (!this.trip || this.trip.done) this.turn(dt);
  }
  /** Looked at: it does not stir. Once he looks away it is no longer there. */
  private stared(): void {
    const p = this.p, n = this.o.nerve; if (this.seen) {
      if (!this.startled) { this.startled = true; p.stop(); this.trip = null; p.lookAt(this.who); }
      if (n === 'flees') { if (this.gaze > 0.35) { this.sound('crawl_brush', 0.9)?.stop(2.5); this.leave(this.o.rest * 0.7); } } else if (this.gaze > (n === 'charges' ? 0.5 : (1.2 + 2.8 * this.o.patience) * (1 + Math.max(0, this.will) / (20 + 80 * this.o.patience)))) this.attack(true); return;
    }
    if (this.unseen < 0.35 || this.job) return; if (this.state === 'searches') { this.startled = false; return; }
    this.look(Math.max(this.o.near, this.far * p.rng.range(0.95, 1.3)), true, false, (h) => {
      if (this.seen) return; this.startled = false; const was = p.position.clone(); if (!h || !this.covered(h.at) || !this.covered(was)) return this.next();
      this.appear(h); this.left = p.rng.range(4, 9); if (p.rng.chance(0.6)) this.sound('crawl_brush', 0.7, was)?.stop(1.6);
    });
  }
  /** Turns towards where he is now and then, not with every step he takes. */
  private turn(dt: number): void { const p = this.p; p.lookAt(this.who); if ((this.turnIn -= dt) > 0) return; this.turnIn = 0.6; const to = toward(p.position, this.known); if (Math.abs(wrap(to - p.heading)) > 18) p.face(to); }

  // ---------------------------------------------------------------------------------------------- the charge
  private attack(looked: boolean): void {
    const p = this.p, d = this.far; this.state = 'hunts'; this.place = null; this.trip = null; this.startled = false; this.passes.length = 0; this.gaze = 0; this.trace = 0; this.miss = 0; this.hunted = 0; this.angry = true; this.warned = this.clock; this.job = null; this.at(this.known); p.stop(); p.lookAt(this.who); p.face(toward(p.position, this.known));
    this.wind = Math.max(0.6, 3 - Math.max(0, d - this.o.catches) / this.o.speed); // heard three seconds before it can be where he stands
    if (!this.sound(looked ? 'creature_scream' : 'creature_growl', 1.2)) this.sound('branch_snap', 1.6); this.frighten(1); this.tell('hunt');
  }
  private hunts(dt: number): void {
    const p = this.p, W = this.g.world, k = this.known; this.hunted += dt; this.frighten(0.9); if (this.wind > 0) { this.wind -= dt; return; }
    if (this.o.nerve === 'flees' && this.seen && this.gaze > 0.7 && this.light()) { this.sound('creature_growl', 0.8); return this.leave(); } if (this.trace > 2.4) { this.search(); this.tell('lost'); return; } if (this.hunted > 32) return this.leave();
    // He has put the light out and keeps still: it runs past where he was, a little to one side.
    const to = this.aim.position; if (this.trace < 0.4) { to.copy(k); this.miss = 0; } else if (!this.miss) { const d = flat(k, p.position) || 1, x = (k.x - p.position.x) / d, z = (k.z - p.position.z) / d; this.miss = this.past(x, z) * Math.min(3.4, 1.4 + d * 0.3); to.set(k.x + x * 3.5 - z * this.miss, k.y, k.z + z * 3.5 + x * this.miss); this.trip = null; }
    if (!this.trip || this.trip.done) this.trip = p.goTo(this.aim as unknown as Target, { speed: this.o.speed, near: 0.4 }); const me = this.at(b);
    if (flat(me, p.position) < this.o.catches && Math.abs(me.y - p.position.y) < 1.6 && this.clock - this.warned >= 2 && this.trace < 0.6 && !(this.who as any).vehicle && W.sees(a.set(me.x, me.y + 1, me.z), c.set(p.position.x, p.position.y + 1, p.position.z))) { this.done = true; p.stop(); this.trip = null; this.breath?.stop(0.5); this.breath = null; this.tell('caught'); }
  }
  /** On which side it goes past the place where it knew him, coming along (x, z): whoever has crept aside by more than a step is passed on the other side, nine times out of ten. That is what makes hiding a skill and no lottery. */
  private past(x: number, z: number): 1 | -1 { const at = this.at(b), k = this.known, off = (at.z - k.z) * x - (at.x - k.x) * z, r = this.p.rng; return Math.abs(off) > 1.2 && r.chance(0.9) ? (off > 0 ? -1 : 1) : r.chance(0.5) ? 1 : -1; }
  /** Goes past where it last knew him, a few steps to one side, a little further, and away. The longer he sits in the dark, the closer it passes. */
  private search(): void {
    const p = this.p, r = p.rng, W = this.g.world, k = this.known, d = flat(k, p.position) || 1, x = (k.x - p.position.x) / d, z = (k.z - p.position.z) / d, side = (this.miss ? Math.sign(this.miss) : this.past(x, z)) * Math.max(1.7, 3.6 - this.dark * 0.04); this.state = 'searches'; this.left = r.range(11, 16) + d / 1.9; this.trip = null; this.place = null; this.startled = false; this.passes.length = 0; this.miss = 0; this.job = null;
    for (const [on, off] of [[0, side], [7, side * 1.2], [26, side * 2]]) { const q = new Vector3(k.x + x * on - z * off, k.y, k.z + z * on + x * off), g = W.ground(q.x, q.z, k.y + 1.5); if (g.none) continue; q.y = g.y; this.passes.push(q); }
  }
  private searches(dt: number): void {
    if (this.trace < 0.3) return this.angry ? this.attack(false) : this.next(); this.left -= dt; if (this.trip && !this.trip.done && this.left > 0) return; const q = this.passes.shift(), n = this.passes.length; if (!q || this.left <= 0) return this.leave();
    this.trip = this.p.goTo(q, { speed: n === 2 ? 1.9 : n === 1 ? 0.9 : 1.7, near: 0.5 }); this.p.lookAt(null); if (n === 1) this.sound('creature_growl', 0.45);
  }

  // ---------------------------------------------------------------------------------------------- what one hears of it
  private sound(id: string, gain: number, at?: Vector3): Playing | null { const g = this.g as any; return typeof g.sound?.play === 'function' && g.assets?.has(id) && (this.p.voice === 'none' || !/^creature/.test(id)) ? g.sound.play(id, { at: at ?? this.p, gain }) : null; }
  private breathes(): void {
    const g = this.g as any, d = this.far, close = this.state !== 'away' && d < (this.state === 'hunts' ? 12 : 6.5); if (close && d < 6) this.frighten(0.75 - d * 0.08); if (close === !!this.breath) return;
    if (!close) { this.breath!.stop(1.2); this.breath = null; } else if (this.p.voice === 'none' && typeof g.sound?.play === 'function' && g.assets?.has('creature_breath')) this.breath = g.sound.play('creature_breath', { at: this.p, loop: true, gain: 1.4 });
  }
}
