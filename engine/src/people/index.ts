import { type Object3D, Vector3 } from 'three/webgpu';
import type { Area, Done, Facing, Game, Hit, Mood, PeoplePart, Person as Contract, Place, Target, Vehicle } from '../contract.ts';
import type { Assets } from '../core/assets.ts';
import { fail, options } from '../core/errors.ts';
import type { Hittable, World } from '../world/index.ts';
import { type GroundPoint, learnHanging } from './body.ts';
import type { Clip } from './clips.ts';
import { Crowd } from './crowd.ts';
import { habit } from './habits.ts';
import type { Lamp } from '../light/lamps.ts';
import { type FearOptions, Fighter, type FightOptions } from './mind.ts';
import { type Prototype, registerLoaders } from './load.ts';
import { nextGrain } from './look.ts';
import { Person } from './person.ts';
registerLoaders();
export { Person } from './person.ts';
export { ACTS, GAITS } from './acts.ts';
export { HABITS } from './habits.ts';
const ear = new Vector3(), spot = new Vector3(), UP = new Vector3(0, 1, 0);

declare module '../contract.ts' {
  interface Person {
    /** Arms them and gives them a mind of their own: watches, warns, takes cover, fires, reloads, retreats, gives up. Done when out of the fight. */
    fight(o?: FightOptions): Done;
    /** Unarmed and afraid of somebody: startles, backs away, runs, puts the hands up. Done when they have given up. */
    fear(o: FearOptions): Done;
    /** Sits down on a thing or at a place. */
    sit(on: Object3D | Place, facing?: Facing): Done;
    /** Stretches an arm out towards something and looks there: over there! */
    pointAt(what: Target | Place | null, o?: { seconds?: number }): Done;
    /** Walk with a character: 'cool', 'old', 'limp', 'drunk', 'zombie', 'tactical', ...; null for their own. */
    gait(name: string | null): void;
    /** Lets go of what is in the hand; it falls to the ground. */
    drop(hand?: 'right' | 'left'): Object3D | null;
    /** What the hand holds. */
    holding(hand?: 'right' | 'left'): Object3D | null;
    /** Gets into a vehicle's seat (hands on the wheel as 'driver'), or onto any object with the eyes at a point of it. */
    ride(on: Vehicle | Object3D | null, seat?: 'driver' | 'passenger' | Object3D | [number, number, number]): Done;
    /** 'walk', 'talk', 'stand', 'down' or the name of the act. */
    readonly busy: string;
    readonly voice: string;
    /** Weapon or tool ready in both hands (1) or carried at rest (0). */
    ready: number;
    /** Looks there for a moment, then goes back to what it was watching. */
    glanceAt(what: Target | Place, seconds?: number): void;
  }
  interface PeoplePart {
    /** A sound people notice: 1 is a shot, 0.3 running feet, 0.1 a walk. */
    noise(at: Vector3, loud: number, what?: string, by?: unknown): void;
    crowd(o: { area: Area; count: number; ids?: readonly string[]; doing?: 'walk' | 'stand' | 'cheer' | 'sit'; /** What they all face, for those who watch or cheer. */ look?: Place }): Object3D;
  }
}

/** Good company for streets, stations and stands. */
const CIVIL = ['man_denim_jacket', 'woman_cardigan', 'man_balding', 'woman_pink_blouse', 'man_grey_jacket', 'woman_long_hair', 'man_beige_sweater', 'woman_blue_blouse', 'man_checked_shirt', 'grandfather', 'woman_short_blond', 'man_diamond_sweater', 'man_track_jacket', 'woman_brown_jacket', 'man_afro', 'man_blue_shirt', 'woman_red_blazer', 'man_hoodie', 'man_red_top', 'man_dark_shirt', 'woman_long_cardigan', 'man_sports_jacket', 'teen_boy_striped', 'teen_girl_hoodie', 'man_black_suit', 'woman_navy_suit', 'woman_skirt_suit', 'man_white_shirt'];
const PACKS = ['motions_rocketbox', 'motions_100style', 'motions_cmu', 'motions_quaternius'];
/** Everybody in the world who is not the player: library people, crowds, and what they know of each other. */
export class People implements PeoplePart, Hittable {
  readonly kind = 'person';
  readonly all: Person[] = [];
  readonly clips = new Map<string, Clip>();
  private g: Game;
  private assets: Assets;
  private seen = new Map<string, number>();
  private count = 0;

  constructor(g: Game) { this.g = g; this.assets = (g as any).assets; (g.world as World).hittables.add(this); }

  private ready(where: string): void { if (this.clips.size) return; for (const p of PACKS) for (const c of this.assets.get<Clip[]>(p, 'motions', where)) this.clips.set(c.name, c); learnHanging(this.clip('m_idle_neutral_01', where)); }
  clip(name: string, where: string): Clip { const c = this.clips.get(name); if (!c) fail(where, `the movement "${name}" is missing`, 'the library is incomplete: run ./setup again.'); return c; }

  add(id: string, o: { at: Place; facing?: Facing; name?: string; voice?: string; mood?: Mood; doing?: string; health?: number; seed?: string }): Person {
    const v = options('people.add', o, { at: 'point', facing: 'number|point?', name: 'string?', voice: 'string?', mood: ['calm|happy|angry|scared|sad|tired|hurt|drunk', 'calm'], doing: 'string?', health: ['positive', 100], seed: 'string?' }), proto = this.assets.get<Prototype>(id, 'person', 'people.add');
    this.ready('people.add');
    const n = this.seen.get(id) ?? 0; this.seen.set(id, n + 1); this.count++;
    const rng = this.g.rng.fork(v.seed ?? `person ${id} ${n}`), at = this.g.world.point(v.at), p = new Person(this.g, this, proto, { at, heading: v.facing === undefined ? rng.range(0, 360) : this.g.world.heading(v.facing, at), name: v.name ?? (n ? `${id} ${n + 1}` : id), voice: v.voice, mood: v.mood, health: v.health, rng, original: n === 0 && v.seed === undefined });
    this.g.scene.add(p.object); this.all.push(p); if (v.doing) p.habit = habit(v.doing, p, this.g);
    return p;
  }
  forget(p: Person): void { const i = this.all.indexOf(p); if (i >= 0) this.all.splice(i, 1); }
  /** Many background people for the price of one or two. `look`: what they all face, for those who watch or cheer. */
  crowd(o: { area: Area; count: number; ids?: readonly string[]; doing?: 'walk' | 'stand' | 'cheer' | 'sit'; look?: Place }): Object3D {
    const v = options('people.crowd', o as any, { area: 'object', count: 'integer', ids: 'array?', doing: ['walk|stand|cheer|sit', 'walk'], look: 'point?' }); if (v.count < 1 || v.count > 400) fail('people.crowd', `the count is ${v.count}`, 'use 1 to 400 people; put several crowds in different places instead of one huge one.');
    const A = v.area as any; if (!(A.round && A.radius > 0) && !(Array.isArray(A.from) && Array.isArray(A.to)) && !(Array.isArray(A.along) && A.along.length > 1 && A.width > 0)) fail('people.crowd', `the area is ${JSON.stringify(v.area)?.slice(0, 80)}`, 'use { round: place, radius: 12 }, { from: [x1, z1], to: [x2, z2] } or { along: [place, place], width: 4 }.');
    this.ready('people.crowd'); const ids: string[] = v.ids ?? this.loaded(); if (!ids.length) fail('people.crowd', 'nobody is loaded to make a crowd of', `name some: ids: ['${CIVIL.slice(0, 8).join("', '")}'].`);
    const c = new Crowd(this.g, ids.map((id) => this.assets.get<Prototype>(id, 'person', 'people.crowd')), this.clips, { area: v.area, count: v.count, doing: v.doing, look: v.look ? this.g.world.point(v.look) : null }, this.g.rng.fork(`crowd ${this.crowds.length}`));
    this.crowds.push(c); this.g.scene.add(c.object); return c.object;
  }
  readonly crowds: Crowd[] = [];
  /** Civilians that are in the pack already, when a game does not say who is in the crowd. */
  private loaded(): string[] { const items = (this.assets.source as any).items, all = Object.keys(items).filter((id) => items[id].kind === 'person' && this.assets.has(id) && !items[id].data?.child && !/creature/.test(id)), plain = all.filter((id) => CIVIL.includes(id)); return (plain.length ? plain : all).slice(0, 12); }
  nearest(to: Vector3, o: { within?: number; except?: readonly Contract[] } = {}): Person | null { let best: Person | null = null, d = o.within ?? Infinity; for (const p of this.all) { if (!p.alive || o.except?.includes(p)) continue; const e = Math.hypot(p.position.x - to.x, p.position.z - to.z); if (e < d && Math.abs(p.position.y - to.y) < 2.5) { d = e; best = p; } } return best; }

  // ---------------------------------------------------------------------------------------------- what people know of each other
  /** The player on foot, if there is one. */
  get player(): { position: Vector3 } | null { const p = (this.g as any).made?.get('player'); return p && (p as any).mode !== 'none' ? p : null; }
  /** The lens: people look into it. */
  readonly camera: Target & { isLens: true } = { position: new Vector3(), isLens: true } as any;
  /** A push away from everybody who is too close, stronger ahead than behind. */
  keepOff(me: Person, wx: number, wz: number): [number, number] {
    let x = 0, z = 0; const v = Math.hypot(wx, wz), p = me.position, add = (qx: number, qz: number, qy: number, r: number) => {
      const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz); if (d > 1.7 || Math.abs(qy - p.y) > 1.6) return;
      if (d < r) { const k = (r - d) * 3.2; x += (dx / (d || 1)) * k; z += (dz / (d || 1)) * k; }
      if (v > 0.3) { const ahead = -(dx * wx + dz * wz) / v / (d || 1); if (ahead > 0.35) { const side = dx * wz - dz * wx > 0 ? 1 : -1, k = (1.7 - d) * ahead * 0.75; x += (wz / v) * side * k; z += (-wx / v) * side * k; } } };
    for (const q of this.all) if (q !== me && q.alive && !q.driven) add(q.position.x, q.position.z, q.position.y, 0.55);
    const pl = this.player; if (pl && !me.driven) add(pl.position.x, pl.position.z, pl.position.y, 0.65);
    return [x, z];
  }
  /** Somebody speaks: those who stand near turn their eyes. */
  spoken(who: Person, seconds: number, loud: boolean): void { for (const p of this.all) if (p !== who && p.position.distanceTo(who.position) < (loud ? 18 : 6)) p.listen(who, seconds); }
  ground(x: number, z: number, y: number): GroundPoint { const g = this.g.world.ground(x, z, y + 0.38); return { y: g.y, nx: g.normal.x, ny: g.normal.y, nz: g.normal.z }; }

  ray(from: Vector3, dir: Vector3, max: number, ignore: readonly unknown[] | undefined): Hit | null {
    let best: Hit | null = null, d = max;
    for (const p of this.all) {
      if (p.child || ignore?.includes(p) || ignore?.includes(p.object)) continue; // shots pass children by
      const h = p.ray(from, dir, d); if (!h) continue; d = h.distance;
      best = { point: from.clone().addScaledVector(dir, d), normal: h.normal, distance: d, surface: 'flesh', object: p.object, person: p, vehicle: null, part: h.part } as Hit & { part: string };
    }
    return best;
  }

  // ---------------------------------------------------------------------------------------------- what can be heard and seen
  /** A sound that people notice: 1 is a shot (heard at 60 m), 0.3 running feet, 0.1 a walk. Walls halve the way it carries. */
  noise(at: Vector3, loud: number, what = 'noise', by: unknown = null): void {
    for (const p of this.all) { if (p === by || !p.alive || !p.mind?.heard) continue; const d = p.position.distanceTo(at), far = loud * 60; if (d > far || (d > far * 0.5 && !this.g.world.sees(ear.copy(p.position).setY(p.position.y + 1.6), at))) continue; p.mind.heard(at, loud, what, by); }
    if (what === 'shot') for (const c of this.crowds) c.scare(at);
  }
  /** A round flies past: it frightens those it was meant for. */
  passing(from: Vector3, dir: Vector3, by: unknown): void {
    for (const q of this.all) { if (q === by || !(q.mind instanceof Fighter) || !q.mind.foes.some((f) => f.who === by)) continue; spot.copy(q.position).setY(q.position.y + 1.2).sub(from); const k = spot.dot(dir); if (k <= 0 || k > 90) continue; const d = spot.addScaledVector(dir, -k).length(); if (d < 1.3) q.mind.passed(d); }
  }
  /** Tells everybody on the same side who the enemy is and where. */
  alarm(p: Person, foe: Target): void { for (const q of this.all) if (q !== p && q.mind instanceof Fighter && q.position.distanceTo(p.position) < 26 && q.mind.foes.some((f) => f.who === foe)) q.mind.heard((foe as any).position.clone(), 0.6, 'call'); }
  /** Rough light at a place in lux: day, and at night every lamp near by. Enough to tell who stands in the dark. */
  lightAt(p: Vector3): number {
    const lamps = ((this.g.engine.lamps as any).found ?? []) as Lamp[]; let lux = 0;
    if (!this.g.sky.night) lux = this.g.world.ray(p, UP, 30, { people: false }) ? 40 : 2000; else lux = 0.25 + this.g.sky.glow * 12;
    for (const l of lamps) { if (!l.on || lux > 60) continue; spot.setFromMatrixPosition(l.matrixWorld); const d2 = Math.max(0.2, spot.distanceToSquared(p)); let k = l.lm * l.level / (12.57 * d2); if (l.kind === 'spot' || l.kind === 'headlamp') { const e = l.matrixWorld.elements, d = Math.sqrt(d2), c = -(e[8] * (p.x - spot.x) + e[9] * (p.y - spot.y) + e[10] * (p.z - spot.z)) / (d * Math.hypot(e[8], e[9], e[10])); k *= c > Math.cos((l.angle * Math.PI) / 360) ? 9 : 0; } lux += k; }
    return lux;
  }
  /** The player makes noise like everybody else: steps by speed, and shots. */
  private listenToPlayer(dt: number): void {
    const p = this.player as any; if (!p?.alive || !this.all.some((q) => q.mind)) return; const v = p.speed ?? 0; if (v > 0.6 && (this.stepIn -= dt) <= 0) { this.stepIn = 0.42; this.noise(p.position, p.crouching ? 0.03 : v > 3 ? 0.3 : 0.1, 'step', p); }
    const w = (this.g as any).made?.get('weapons')?.current as { id: string; rounds: number } | null | undefined; if (w && this.gun.id === w.id && w.rounds < this.gun.rounds) { ear.copy(p.position).setY(p.position.y + 1.3); const at = ear.clone(), aim = p.person?.body?.aim as Vector3 | undefined; this.noise(at, 1, 'shot', p); if (aim) this.passing(at, spot.copy(aim).sub(at).normalize().clone(), p); } this.gun = w ? { id: w.id, rounds: w.rounds } : { id: '', rounds: 0 };
  }
  private stepIn = 0; private gun = { id: '', rounds: 0 };

  step(dt: number): void { (this.camera.position as Vector3).copy(this.g.engine.eye.position); this.listenToPlayer(dt); for (const p of [...this.all]) p.step(dt); for (const c of this.crowds) c.step(dt); }
  frame(dt: number): void { nextGrain(this.g.engine.view.index); for (const p of this.all) p.frame(dt); for (const c of this.crowds) c.frame(); }
  end(): void { for (const p of this.all) p.object.removeFromParent(); this.all.length = 0; this.crowds.length = 0; (this.g.world as World).hittables.delete(this); }
}
