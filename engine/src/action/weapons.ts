import { type Mesh, Object3D, Vector3 } from 'three/webgpu';
import type { Game, Hit, Person, Surface, Vehicle, WeaponsPart } from '../contract.ts';
import { choose, fail, nearest, options } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import { follows, type Link, tells, type Things } from '../core/link.ts';
import { lensesOf, nearestEye, ofPlayer, playersOf, presentOf, wearerOf, shared } from '../core/seats.ts';
import { HOLDS } from '../camera/motion.ts';
import { TriggerEffect } from '../input/dualsense-protocol.ts';
import type { Props } from '../props/index.ts';
import type { Prefab } from '../props/load.ts';
import type { Fx } from './fx.ts';
import { ALSO, DEEDS, type Gun, GUNS, TOOLS } from './guns.ts';
import { type ArmModel, fist, type HandPlace, openHand } from './hands.ts';
import type { Player } from './player.ts';
import { dressed, sleevesOf } from './sleeves.ts';
import { Beam, lens } from './torch.ts';
import { ease, type Frame, hill, InHands, makeThing, ramp, type Thing } from './view.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** How deep a bullet of energy 1 goes, metres. What is not listed stops it. */
/** Small things that are gone when they are hit. */
const BURSTS = /bottle|glass|jar|vase|bulb/;
/** A car and an aircraft are met by their bodywork. A boat is a vehicle too, but what is met there are its planks and panes, as in a house. */
const bodywork = (h: Hit): boolean => !!h.vehicle && h.object === h.vehicle.object;
/** Small noises of the hands: a switch, a radio, the button of a camcorder. */
const NOISES = { switch: ['torch_switch', 0.8], talk: ['radio_signals', 0.6], film: ['camcorder_beep', 0.6] } as const;
const DEEP: Partial<Record<Surface, number>> = { glass: 0.05, cloth: 0.4, leaves: 0.6, grass: 0.3, carpet: 0.05, wood: 0.055, tile: 0.012, snow: 0.35, water: 0.5, metal: 0.0022, flesh: 0.16, concrete: 0.012 };

interface Carried {
  id: string; thing: Thing; gun: Gun | null; rounds: number; spare: number; glow: ((on: number) => void) | null; charge: number;
  /** Of somebody at another machine: as many as he can have left, by what he was given and has fired; and how many of its bullets may still have met somebody, or a thing (`spent`). */
  most: number; hits: number; holes: number;
}
/** Whoever is hit was dead already: nobody is shot twice (people/police.ts). */
type Struck = Hit & { late?: true };
/** What this needs of a body besides (people/person.ts). */
type Figure = Person & { readonly child: boolean; /** Remembers how it was in the moment before it is hit. */ noted(): void; frightened(at: Vector3): void };
interface Act { name: string; t: number; seconds: number; run(f: Frame, t: number, s: number): void; at?: [number, () => void][]; done?(): void; /** Shots and blows cut it short. */ loose?: boolean }

/** What the player holds, and every shot in the world. Of several players each has one: his own hands, and shots that find everybody. */
export class Weapons implements WeaponsPart {
  readonly hands: InHands | null;
  /** The light in the player's hand or under the barrel. */
  readonly beam = new Beam();
  private g: Game;
  private fx: Fx;
  private rng: Random;
  private bag: Carried[] = [];
  private now: Carried | null = null;
  private next: Carried | null | undefined;
  private act: Act | null = null;
  private wait = 0;
  private heat = 0;
  private smoke = 0;
  private aiming = 0;
  private climb = 0;
  private settle = 0;
  /** Who wants to hear of every hit, whoever has fired: one list for all hands. */
  private readonly listeners: ((hit: Hit, by: unknown) => void)[] & { spares?: WeaponsPart['spares'] };
  /** The first pair of hands looks after what there is only once. */
  private readonly first: boolean;
  private hung: Object3D | null = null;
  private hungLeft: Object3D | null = null;
  /** Is it these hands that hold this, and not somebody who has put it into them? @internal */
  holds(o: Object3D): boolean { return o === this.hung || o === this.hungLeft; }
  private fired = 0;
  private torchThing: Thing | null = null;
  private torchGlow: ((on: number) => void) | null = null;
  /** What the ring of his lens has been turned to, for the sights. */
  private ring: number | null = null;
  private feel = '';
  private spin = 0;
  private spray = 0;
  private near = 0;
  private wall = 0;
  private live: { object: Object3D; left: number }[] = [];
  private things = new Map<string, Thing>();
  private tick = 0;

  constructor(g: Game) {
    const n = ((g as any).seat?.n ?? 1) as number; this.g = g; this.fx = g.fx as Fx; this.first = n === 1; this.rng = g.rng.fork(n > 1 ? `weapons ${n}` : 'weapons'); this.listeners = ((g as any).root?.hits as Weapons['listeners'] | undefined) ?? [];
    this.worn = (g.player as unknown as Player).wear; this.mine = [g.player];
    this.hands = (g as any).assets.has('arm_plain') && !(g.player as unknown as Player).far ? new InHands(g, this.arms()) : null; // nobody here looks through the eyes of somebody who sits elsewhere
    this.beam.userData.who = g.player; g.scene.add(this.beam);
  }

  /** The forearms in the clothes the player wears. */
  private arms(): ArmModel { const { sleeves, gloves } = this.worn, { arm, cloth } = sleevesOf(sleeves, 'player.walk'), m = (this.g as any).assets.get(arm, 'arm', 'player.walk') as ArmModel; return { ...m, material: dressed(m.material, cloth, gloves, arm === 'arm_bare' ? 0.68 : 0) }; }
  private worn: Player['wear'];
  /** How many grenades he carries. A phone shows their button only then. */
  get grenades(): number { for (const c of this.bag) if (c.id === 'grenade') return c.rounds + c.spare; return 0; }
  /** A gun is in the player's hands: help with aiming makes sense. */
  get armed(): boolean { return !!this.now?.gun; }

  // ------------------------------------------------------------------------------------------------ calls for games
  give(id: string | null, o: { rounds?: number; spare?: number } = {}): void {
    (this.g.player as unknown as Player).arms.add([id, o]); if (id === null) { this.bag = []; this.next = null; return; }
    const x = options('weapons.give', o, { rounds: 'integer?', spare: 'integer?' }), real = this.name(id, 'weapons.give'), gun = GUNS[real] ?? null, have = this.bag.find((c) => c.id === real);
    for (const k of ['rounds', 'spare']) if (x[k] < 0) x[k] = 0; // less than none is none: a reload would fill the hole as well
    if (have) { const more = x.spare ?? gun?.spare ?? 1; have.spare += more; have.most += more; if (x.rounds !== undefined) { have.most += Math.max(0, x.rounds - have.rounds); have.rounds = x.rounds; } this.next = have; return; }
    const thing = this.thing(real, 'weapons.give'), c: Carried = { id: real, thing, gun, rounds: x.rounds ?? gun?.rounds ?? 1, spare: x.spare ?? gun?.spare ?? (real === 'grenade' ? 2 : 0), most: 0, hits: 0, holes: 0, glow: null, charge: 1 }; c.most = c.rounds + c.spare;
    if (/^torch/.test(real)) c.glow = lens(thing.object);
    this.bag.push(c); this.next = c;
  }
  /** What somebody at another machine has in his hand, by his own word: one of those he was given, and where it is decided no more in it than he can have left. @internal */
  carries(c: readonly [id: string, rounds: number, spare: number] | null): void {
    const have = c && this.bag.find((x) => x.id === c[0]); if (!have) { if (!c && this.now) this.next = null; return; } const free = follows(this.g) || this.g.cheat.endless, n = (x: number): number => Math.max(0, Math.floor(x) || 0);
    have.rounds = free ? c![1] : Math.min(n(c![1]), have.gun?.rounds ?? have.most, have.most); have.spare = free ? c![2] : Math.min(n(c![2]), have.most - have.rounds); if (this.now !== have) this.next = have;
  }

  // ---- what somebody at another machine says he has done with them: this copy decides, and his page may say anything
  /** When his shots were reckoned last, and when he struck last. */
  private reckoned = 0; private struckAt = -9;
  /**
   * So many more shots by his own count. That many bullets of this gun may have met somebody, no more than it can fire in that time, and four times as many holes, for one goes through a pane and the wall
   * behind it. @internal
   */
  spent(shots: number): void {
    const c = this.next ?? this.now, { time, cheat } = this.g, since = time - this.reckoned; if (!c?.gun || !(shots > 0)) return; this.reckoned = time; const n = Math.min(shots, Math.ceil((since * c.gun.rate) / 40) + 2, cheat.endless ? Infinity : c.most); if (!cheat.endless) c.most -= n;
    const most = c.gun.pellets * (c.gun.rate / 60 + 4); c.hits = Math.min(most, c.hits + n * c.gun.pellets); c.holes = Math.min(most * 4, c.holes + n * c.gun.pellets * 4);
  }
  /**
   * What he can have done it with, from there to there: a gun that he was given and has fired; or `null` for what is in his hand, within reach. Undefined: with nothing. Which one it was nobody has said. So it is one that can do so much
   * there (`most`: how many times what it does to a chest), rather one with bullets that nobody has asked about yet, rather the one in his hand, and then the weakest: what a small gun has done takes no shot from the big one beside it.
   */
  private means(from: Vector3, at: Vector3, what: 'hits' | 'holes', damage = 0, most = 1): Gun | null | undefined {
    const p = this.g.player as unknown as Player, far = from.distanceTo(at), { time, cheat } = this.g; if (!p.alive || !(from.distanceTo(p.head) < 4) || !(far > 0.01)) return undefined; const hand = this.next ?? this.now, fits = (c: Carried): number => { const harm = c.gun!.damage * 0.5 ** (far / c.gun!.half); return (harm * most > damage - 0.1 ? 4 - harm / 1e3 : harm / 1e3) + (c[what] > 0 ? 2 : 0) + (c === hand ? 1 : 0); };
    let best: Carried | null = null; for (const c of this.bag) if (c.gun && c[what] > -Math.min(3, cheat.endless ? 3 : c.most) * c.gun.pellets * (what === 'hits' ? 1 : 4) && (!best || fits(c) > fits(best)) && this.reaches(c.gun, from, at)) best = c;
    if (best) { best[what]--; return best.gun; } if (!this.current || far > 2.4 || time - this.struckAt < 0.4 || !this.reaches(null, from, at)) return undefined; this.struckAt = time; return null; // nobody strikes with empty hands
  }
  /**
   * The harm he can have done from there to there, to somebody or to a player, who bears more: 0 if none. With a gun he was given and has fired, no more than it does at that distance to a head, and where a bullet gets to; or with what he has in his hand,
   * within reach. The word of a hit may be here before that of its shot, so three shots of each gun are taken on trust, if there are as many left in it. @internal
   */
  credible(damage: number, from: Vector3, at: Vector3, player: boolean): number {
    if (!(damage > 0)) return 0; const most = player ? 3.3 * 0.45 : 3.3, by = this.means(from, at, 'hits', damage, most); if (by === undefined) return 0;
    return Math.min(damage, (by ? by.damage * 0.5 ** (from.distanceTo(at) / by.half) : TOOLS[(this.next ?? this.now)?.id ?? '']?.damage ?? 34) * most);
  }
  /** A bullet or a blow of his has met a thing there. What that is this copy looks for itself, and what comes of it happens here: whoever listens for hits hears of it, a bottle bursts, a cup flies. @internal */
  meets(from: Vector3, at: Vector3): boolean {
    const by = this.means(from, at, 'holes'); if (by === undefined) return false; const me = this.g.player, d = at.clone().sub(from), far = d.length(), power = by?.energy ?? 4; d.divideScalar(far || 1);
    const small = by && this.looseThing(from, d, far + 0.6); if (small && Math.abs(small.distance - far) < 0.6) { this.flies(small, from, d, 0, power, me); return true; }
    const start = at.clone().addScaledVector(d, -Math.min(0.4, far / 2)), h = this.g.world.ray(start, d, 0.8, { ignore: this.own as any }) as Hit | null; if (!h || h.person || bodywork(h)) return false; h.distance += start.distanceTo(from);
    if (!by && h.surface === 'glass') this.shatter(h); this.bump(h, d, power); for (const l of this.listeners) l(h, me); return true;
  }
  /** What a bullet or a blow does to things happens where it is decided, and is told from there. Here one sees and hears it, and asks for it if it was his own. */
  private get shows(): boolean { return this.blank || follows(this.g); }
  /** His own has met a thing. If it is one that bursts it is out of sight at once, and there again if nobody else knows of it. */
  private met(from: Vector3, at: Vector3, o: Object3D | null = null): void {
    if (this.blank) return; ((this.g as any).link as Link).ask('hit', this.g.player.n, 3, 1, 1, from.x, from.y, from.z, at.x, at.y, at.z); if (o && BURSTS.test(o.name)) { o.visible = false; this.hidden.push({ o, until: this.g.time + 2 }); }
  }
  private hidden: { o: Object3D; until: number }[] = [];
  /** Does a bullet get from there to there, through what it goes through? Without a gun: is nothing in between? People and cars have moved on meanwhile, and are not asked. */
  private reaches(gun: Gun | null, from: Vector3, at: Vector3): boolean {
    const w = this.g.world, d = at.clone().sub(from), p = from.clone(), only = { people: false, vehicles: 'block' } as const; let left = d.length() - 0.5, power = gun?.energy ?? 0; d.normalize();
    for (let n = 0; n < 6; n++) {
      const h = left > 0 ? w.ray(p, d, left, only) : null; if (!h) return true; const deep = (DEEP[h.surface] ?? 0) * power; if (!deep) return false;
      let far = 0.012; const out = w.ray(new Vector3().copy(h.point).addScaledVector(d, 0.004), d, deep + 0.02, only); if (out && out.object === h.object) far = out.distance + 0.004; else if (!/^(glass|leaves|cloth|grass)$/.test(h.surface)) return false; if (far > deep) return false;
      power *= h.surface === 'glass' ? 0.86 : 1 - 0.7 * (far / deep); p.copy(h.point).addScaledVector(d, far + 0.006); left -= h.distance + far;
    } return false;
  }
  /** A grenade out of his bag, if he can have one left. How many he has now his own word may have said already, or says next: it is not taken off twice. @internal */
  throws(): boolean {
    const c = this.bag.find((x) => x.id === 'grenade'); if (!c || c.most <= 0) return false; c.most--; if (c.rounds + c.spare > c.most) { if (c.rounds > 0) c.rounds--; else c.spare--; if (!c.rounds && c.spare) { c.spare--; c.rounds = 1; } }
    if (!c.rounds) this.out(c); return true;
  }
  /** Nothing is left of it: it is no longer among what he changes over to. */
  private out(c: Carried): void { this.bag = this.bag.filter((x) => x !== c); if ((this.next ?? this.now) === c) this.next = this.bag[0] ?? null; }
  /** Somebody who plays on another copy has hit this one, as he has seen it: it counts here. Whoever listens for hits hears of it. @internal */
  claimed(him: Person | Player | Vehicle, damage: number, from: Vector3, at: Vector3): void {
    const me = this.g.player, car = 'controls' in him, who = car ? null : 'person' in him ? (him as Player).figure : (him as Person); if ((who as Figure | null)?.child) return; // shots pass children by on every copy: no honest one says so
    if (car) (him as any).hit?.(damage, at, at.clone().sub(from).normalize()); else if ('person' in him) { (who as Figure | null)?.noted(); (him as Player).shot(damage, from); } else (him as Person).hit(damage, from, at);
    const h: Hit = { point: at, normal: from.clone().sub(at).normalize(), distance: from.distanceTo(at), surface: car ? 'metal' : 'flesh', object: (him as { object?: Object3D }).object ?? who?.object ?? null, person: who, vehicle: car ? (him as Vehicle) : null } as Hit; for (const l of this.listeners) l(h, me);
  }
  /** Shown only: his own copy has fired it, and says itself whom it has met. */
  private blank = false;
  private asks(kind: 0 | 1 | 2, n: number, damage: number, from: Vector3, at: Vector3): void { if (n && !this.blank) ((this.g as any).link as Link).ask('hit', this.g.player.n, kind, n, Math.round(damage * 10) / 10, from.x, from.y, from.z, at.x, at.y, at.z); }
  get current(): { id: string; rounds: number; spare: number } | null { const c = this.next ?? this.now; return c && this.next !== null ? { id: c.id, rounds: c.rounds, spare: c.spare } : null; }
  get inSight(): Person | null {
    const l = this.line(), own = this.beside(this.own, this.g.player); let { from } = l, left = 150; for (let n = 0; n < 6; n++) { const h = this.g.world.ray(from, l.dir, left, { ignore: own }); if (!h || h.person || h.surface !== 'glass') return h?.person ?? null; from = h.point.clone().addScaledVector(l.dir, 0.02); left -= h.distance + 0.02; } return null; // a pane stops neither eyes nor bullets, and a bullet goes on five times (`flight`)
  }
  /** Himself, for rays that begin at him: his body, or the figure that stands for him among several. */
  private get own(): unknown[] { const p = this.g.player as unknown as Player, f = p.figure; if ((this.mine[1] ?? null) !== f) this.mine = f ? [p, f, f.object] : [p]; return this.mine; }
  private mine: unknown[];
  /** One rule for everybody's hands, kept with that list. */
  get spares(): WeaponsPart['spares'] { return this.listeners.spares ?? null; }
  set spares(fn: WeaponsPart['spares']) { if (fn && typeof fn !== 'function') fail('weapons.spares', 'that is not a function', 'say whom shots fly past: g.weapons.spares = (who, by) => team.includes(who), or null for nobody.'); this.listeners.spares = fn; }
  private safe(who: Person | Player, by: unknown): boolean { const s = this.listeners.spares; if (!s) return false; return !!s('health' in who && 'joint' in who ? wearerOf(this.g, who) ?? (who as Person) : (who as Player), by); }
  /** These, and everybody whom he does not hit. */
  private beside(own: unknown[], by: unknown): unknown[] { if (!this.listeners.spares || !(this.g as any).made?.get('people')) return own; const all = [...own]; for (const p of this.g.people.all) if (this.safe(p, by)) all.push(p, p.object); return all; }
  onHit(fn: (hit: Hit, by: unknown) => void): void { if (typeof fn !== 'function') fail('weapons.onHit', 'that is not a function', 'pass one: g.weapons.onHit((hit, by) => { ... }).'); this.listeners.push(fn); }

  /** `dice`: the chance of a shot another copy has decided. @internal */
  fire(id: string, from: Vector3, direction: Vector3, by?: unknown, dice?: number): Hit | null {
    const real = this.name(id, 'weapons.fire'), gun = GUNS[real];
    if (!gun) fail('weapons.fire', `"${id}" does not shoot`, `use one of: ${Object.keys(GUNS).join(', ')}.`);
    if (!Number.isFinite(from?.x + from?.y + from?.z)) fail('weapons.fire', 'the starting point is broken', 'pass Vector3s: g.weapons.fire("pistol", from, to.clone().sub(from), guard).');
    if (!(direction?.lengthSq() > 1e-9)) fail('weapons.fire', 'the direction has no length', 'pass a direction, not a place: target.clone().sub(from).');
    const dir = direction.clone().normalize(), r = this.rng as Random, link = (this.g as any).link as Link | null; if (link) { r.dice = dice ?? r.dice; tells(this.g, 'fire', real, from, dir, by ?? null, r.dice); } // the same scatter on every copy
    this.fx.muzzle(from, dir, gun.flash, gun.smoke, gun.light);
    this.bang(gun, from); if (by && follows(this.g)) (this.g as any).made?.get('people')?.scatter?.(from); // where it is decided whoever fires says so himself, to all who have ears (people/mind.ts)
    this.casing(gun, from.clone().addScaledVector(dir, -0.35), dir);
    return this.shoot(gun, from, dir, by, 1);
  }

  // ------------------------------------------------------------------------------------------------ names and models
  private name(id: string, where: string): string {
    const all = { ...GUNS, ...TOOLS } as Record<string, unknown>, real = Object.hasOwn(all, id) ? id : ALSO[id], items = (this.g as any).assets.source.items;
    if (real) return real;
    if (items[id]?.data?.hold) return id;
    return choose(where, 'weapon or tool', id, Object.fromEntries(Object.keys(all).map((k) => [k, k])), nearest(id, Object.keys(all)).length ? '' : 'Other library models can be given if they have a grip.');
  }
  private thing(id: string, where: string): Thing { let t = this.things.get(id); if (!t) { const p = (this.g as any).assets.get(id, 'model', where) as Prefab; t = makeThing(id, p, GUNS[id]?.weight ?? TOOLS[id]?.weight ?? 1); t.object.userData.hold = t.kind; if (id === 'microphone') (this.g.props as unknown as Props | undefined)?.signed(id, t.object); this.things.set(id, t); } return t; }

  // ------------------------------------------------------------------------------------------------ bullets
  /** One pull of the trigger: every pellet, through what it can go through. */
  private shoot(gun: Gun, from: Vector3, dir: Vector3, by: unknown, spread: number, muzzle = from): Hit | null {
    let first: Hit | null = null; const me = this.g.player, own = by === undefined ? [] : [by, (by as any)?.object, (by as any)?.person, (by as any)?.double].filter(Boolean);
    for (let i = 0; i < gun.pellets; i++) {
      const d = this.scatter(dir, gun.spread * spread), h = this.flight(gun, from, d, by, own);
      if (h && (!first || h.person || (!first.person && h.distance < first.distance))) first = h;
      if (gun.tracer && this.fired++ % gun.tracer === 0) { const end = from.clone().addScaledVector(d, h?.distance ?? 500).sub(muzzle), far = end.length(); this.fx.tracer(muzzle, end.divideScalar(far), far); }
      if (i === 0) this.passing(from, d, h?.distance ?? 400, by === me || by === me.person);
    }
    return first;
  }
  private scatter(dir: Vector3, deg: number): Vector3 { const r = this.rng, a = r.range(0, 6.283), s = Math.abs(r.bell(deg * 0.5)) * RAD, e = new Vector3(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize(), f = new Vector3().crossVectors(dir, e); return dir.clone().addScaledVector(e, Math.cos(a) * Math.tan(s)).addScaledVector(f, Math.sin(a) * Math.tan(s)).normalize(); }

  private flight(gun: Gun, start: Vector3, d0: Vector3, by: unknown, own: unknown[]): Hit | null {
    const g = this.g, w = g.world, d = d0.clone(), p = start.clone(); let power = gun.energy, left = 900, gone = 0, first: Hit | null = null; const ignore = [...this.beside(own, by)];
    for (let n = 0; n < 6 && power > 0.12; n++) {
      const h = w.ray(p, d, left, { ignore }) as Hit | null, bare = this.throughPlayer(p, d, h?.distance ?? left, by), loose = this.looseThing(p, d, Math.min(bare?.far ?? h?.distance ?? left, 60));
      if (loose) { /* on the way to whatever stops it, no further */ if (!this.shows) { const x = this.flies(loose, p, d, gone, power, by); first ??= x; } else { const at = p.clone().addScaledVector(d, loose.distance); this.rings(loose.object, at, d); if (by === g.player) this.met(start, at, loose.object); } power *= 0.8; }
      if (bare) { // he has no body that a ray could have met, but it is a hit like any other
        const at = p.clone().addScaledVector(d, bare.far), y = at.y - bare.who.position.y, far = gone + bare.far, damage = gun.damage * (power / gun.energy) * 0.5 ** (far / gun.half) * (y > 1.48 ? 3 : y < 0.8 ? 0.5 : 1) * 0.45, x: Hit = { point: at, normal: d.clone().negate(), distance: far, surface: 'flesh', object: null, person: null, vehicle: null };
        if (this.blank || follows(g)) { if (by === g.player) this.asks(1, bare.who.n, damage, start, at); } else { bare.who.shot(damage, start); for (const l of this.listeners) l(x, by); } return first ?? x;
      }
      if (!h) return first;
      gone += h.distance; left -= h.distance; h.distance = gone; first ??= h;
      const damage = gun.damage * (power / gun.energy) * 0.5 ** (gone / gun.half);
      const told = this.blank || follows(g); if (h.person) { if (!h.person.alive) (h as Struck).late = true; this.hurt(h, h.person, damage, start, by); }
      else if (bodywork(h)) if (!told) (h.vehicle as any).hit?.(damage, h.point, d); else if (by === g.player) this.asks(2, ((g as any).things as Things).of(h.vehicle), damage, start, h.point);
      this.fx.impact(h, d, power * (gun.pellets > 1 ? 0.55 : 1));
      if (gone < 80) this.strike(h, power);
      if (!told) for (const l of this.listeners) l(h, by);
      if (!h.person && !bodywork(h)) if (!told) this.bump(h, d, power); else if (by === g.player && n < 3) this.met(start, h.point);
      // Through it, if it is thin: look for the far side from within.
      const deep = (DEEP[h.surface] ?? 0) * power; if (!deep) return first;
      let far = 0.012, out: Hit | null = null;
      if (h.person) { far = 0.3; ignore.push(h.person, (h.person as any).object); } else { out = w.ray(new Vector3().copy(h.point).addScaledVector(d, 0.004), d, deep + 0.02, { ignore, people: false, vehicles: 'block' }); if (out && out.object === h.object) far = out.distance + 0.004; else if (h.surface !== 'glass' && h.surface !== 'leaves' && h.surface !== 'cloth' && h.surface !== 'grass') return first; }
      if (far > deep && !h.person) return first;
      if (out && out.object === h.object && far > 0.006) { out.normal.copy(out.normal.dot(d) < 0 ? out.normal.negate() : out.normal); this.fx.impact({ ...out, normal: out.normal }, d.clone().negate(), power * 0.7); }
      power *= h.surface === 'glass' ? 0.86 : h.person ? 0.3 : 1 - 0.7 * (far / deep);
      const bend = h.surface === 'glass' ? 0.6 : 2.6; d.copy(this.scatter(d, bend)); p.copy(h.point).addScaledVector(d, far + 0.006); left -= far;
    }
    return first;
  }
  /** A player without a body is no obstacle for rays, but bullets find him, unless he has fired them: the first one along the shot, and how far away he stands. */
  private throughPlayer(from: Vector3, d: Vector3, max: number, by: unknown): { who: Player; far: number } | null {
    let who: Player | null = null, near = max; for (const p of presentOf(this.g)) { const far = p === by || this.safe(p, by) ? null : this.passes(p, from, d, near); if (far !== null) { who = p; near = far; } } return who && { who, far: near };
  }
  private passes(p: Player, from: Vector3, d: Vector3, max: number): number | null {
    if (p.figure || p.vehicle || !p.alive) return null;
    // He stands on his feet and leans with his head: the higher the bullet comes, the further out he is.
    const flat = d.x * d.x + d.z * d.z, at = (x: number, z: number) => (flat < 1e-6 ? 0 : ((x - from.x) * d.x + (z - from.z) * d.z) / flat), y0 = from.y + d.y * at(p.position.x, p.position.z) - p.position.y, k = clamp(y0 / Math.max(0.5, p.head.y - p.position.y), 0, 1), x = p.position.x + (p.head.x - p.position.x) * k, z = p.position.z + (p.head.z - p.position.z) * k, t = at(x, z); if (t <= 0 || t > max) return null;
    const y = from.y + d.y * t - p.position.y; return Math.hypot(from.x + d.x * t - x, from.z + d.z * t - z) < 0.25 && y > 0 && y < (p.crouching ? 1.15 : 1.78) ? t : null;
  }
  private hurt(h: Hit, who: Person, damage: number, from: Vector3, by: unknown): void {
    let k = 1; const part = (h as any).part as string | undefined;
    if (part) k = /head|neck/i.test(part) ? 3.2 : /arm|hand|leg|foot/i.test(part) ? 0.5 : 1; else { const y = h.point.y - who.position.y; k = y > 1.48 ? 3 : y < 0.8 ? 0.5 : 1; }
    const him = wearerOf(this.g, who); if (this.blank || follows(this.g)) { if (by === this.g.player) this.asks(him ? 1 : 0, him ? him.n : ((this.g as any).things as Things).of(who), damage * k * (him ? 0.45 : 1), from, h.point); return; }
    if (him) { (who as Figure).noted(); him.shot(damage * k * 0.45, from); return; }
    who.hit(damage * k, from, h.point);
  }
  /** Sound of the hit, by what was hit. */
  private strike(h: Hit, power: number): void {
    const f = h.surface, fx = this.fx, r = this.rng.next(), p = h.point;
    if (h.person) { fx.sound('punch', p, { gain: 0.5 }); return; }
    if (f === 'glass') { fx.sound('glass_break', p, { gain: 0.8 }); return; }
    if (f === 'metal') fx.sound(r < 0.3 ? 'bullet_ricochet' : 'impact_metal', p, { gain: 0.7 }); else if (f === 'wood') fx.sound('impact_wood', p, { gain: 0.6 }); else { fx.sound('bullet_impact', p, { gain: 0.6 + 0.1 * power }); if (r < 0.14 && (f === 'concrete' || f === 'asphalt' || f === 'gravel')) fx.sound('bullet_ricochet', p, { gain: 0.6 }); }
  }
  /** Bullets that pass the camera crack and whizz. */
  private passing(from: Vector3, d: Vector3, far: number, mine: boolean): void {
    const lenses = lensesOf(this.g), all = playersOf(this.g), apart = lenses.length > 1, near = new Vector3(), off = (p: Vector3): number => { const t = clamp(new Vector3().subVectors(p, from).dot(d), 0, far); near.copy(from).addScaledVector(d, t); return t > 4 ? near.distanceTo(p) : Infinity; }, frightens = (p: Player): void => { p.fear = Math.min(1, p.fear + 0.16); };
    lenses.forEach((c, i) => {
      if (mine && (!apart || all[i] === this.g.player)) return; const e = off(c.position); if (e >= 3.2) return;
      this.fx.sound('bullet_whizz', near.clone(), { gain: clamp(1.2 - e * 0.3, 0.2, 1) }); if (e < 1.6 && (apart ? all[i] : all.length < 2)) frightens(apart ? all[i]! : (this.g.player as unknown as Player));
    });
    if (!apart && all.length > 1) for (const p of all) if (!(mine && p === this.g.player) && off(p.head) < 1.6) frightens(p); // on a screen they share it is not the lens that is afraid
  }

  /** Props too small to be solid: cups, bottles, cans. Tested by their bounding ball. */
  private looseThing(from: Vector3, d: Vector3, max: number): { object: Object3D; distance: number } | null {
    let best: { object: Object3D; distance: number } | null = null; const items = (this.g as any).assets.source.items, { scene, engine: { tick } } = this.g, { small } = this, many = scene.children.length;
    if (this.sought !== tick || this.among !== many) { // once in a step: nine pellets ask one after the other, and each again behind every pane
      this.sought = tick; this.among = many; small.length = 0; const look = (o: Object3D) => { for (const c of o.children) { if (!c.visible || c === this.hands?.root || c.name === 'hands' || c.userData.person || c.userData.vehicle /* what somebody holds or wears, and what is in a car or on it, stays there */) continue; const it = c.name && items[c.name]; if (it?.kind === 'model' && it.data?.size && Math.max(...it.data.size) < 0.45) small.push(c); else if (c.children.length && !(c as any).isBone) look(c); /* a cup stands in a house, in its kitchen, in an open cupboard, on somebody's raft */ } }; look(scene);
    }
    for (const c of small) { const size = items[c.name]?.data?.size as number[] | undefined; if (!size || !c.visible || !c.parent) continue; /* taken away or renamed since, by whoever listens for hits */ c.getWorldPosition(v0); v0.y += size[1] / 2; const t = v1.subVectors(v0, from).dot(d); if (t > 0.1 && t < max && v1.addScaledVector(d, -t).length() < Math.max(...size) * 0.42 && (!best || t < best.distance) && (c.parent === scene || c.parent.parent === scene || this.stands(c))) best = { object: c, distance: t }; }
    return best;
  }
  /** Is there something under its foot? A clock or a lamp on the wall of a room has nothing there: it is fastened, and stays. */
  private stands(o: Object3D): boolean { const foot = o.getWorldPosition(new Vector3()); foot.y += 0.05; return !!this.g.world.ray(foot, UP.clone().negate(), 0.12, { ignore: [o], people: false, vehicles: 'block' }); }
  /** Those there were when one of them was last looked for, and in which step and among how many things that was. */
  private readonly small: Object3D[] = []; private sought = -1; private among = 0;
  /** A bullet from `p` along `d` has met a small thing, where that is decided: whoever listens hears of it, and it flies or bursts. */
  private flies({ object: o, distance }: { object: Object3D; distance: number }, p: Vector3, d: Vector3, gone: number, power: number, by: unknown): Hit {
    const at = p.clone().addScaledVector(d, distance), h: Hit = { point: at, normal: d.clone().negate(), distance: gone + distance, surface: BURSTS.test(o.name) ? 'glass' : 'wood', object: o, person: null, vehicle: null };
    for (const l of this.listeners) l(h, by); if (o.parent) this.knock(o, at, d, power); else this.rings(o, at, d); return h; // the game may have taken it away itself
  }
  /** Glass flies and rings, whatever becomes of the rest. */
  private rings(o: Object3D, at: Vector3, d: Vector3): void { if (/bottle|glass|jar|vase|lamp|bulb|mug|cup|plate|screen|tv|phone/.test(o.name)) { this.fx.burst('glass', at, { direction: d, size: 0.32, count: 26 }); this.fx.sound(/bottle|glass|jar/.test(o.name) ? 'glass_bottle' : 'glass_break', at, { gain: 0.8 }); } }
  private knock(o: Object3D, at: Vector3, d: Vector3, power: number): void {
    this.rings(o, at, d); if (BURSTS.test(o.name)) { this.g.world.remove(o); return; }
    const r = this.rng, mass = 0.25; this.g.world.tumble(o, { mass, bounce: 0.3, velocity: d.clone().multiplyScalar(2 + 1.6 * power).add(new Vector3(r.range(-0.6, 0.6), r.range(1, 2.6), r.range(-0.6, 0.6))), spin: new Vector3(r.range(-14, 14), r.range(-14, 14), r.range(-14, 14)) });
    this.fx.contact('hit', 'metal', at, 0.3);
  }
  /** Things that already fall or lie loose get pushed. */
  private bump(h: Hit, d: Vector3, power: number): void { const list = (this.g.world as any).bodies?.list as { object: Object3D; push(i: Vector3, at?: Vector3): void }[] | undefined; if (!list || !h.object) return; for (let o: Object3D | null = h.object; o; o = o.parent) { const b = list.find((x) => x.object === o); if (b) { b.push(d.clone().multiplyScalar(3.4 * power), h.point); return; } } }

  /** Report of a gun: near, further off, far away. */
  private bang(gun: Gun, at: Vector3): void {
    const d = nearestEye(this.g, at).far, rifle = gun.energy > 2 || gun.pellets > 1, id = d > 170 && rifle ? 'shot_rifle_far' : d > 45 ? gun.mid : gun.sound;
    if (!this.fx.sound(id, at, { gain: gun.loud, rate: (gun.pitch ?? 1) * this.rng.range(0.98, 1.02), far: 1500 }) && id !== gun.sound) this.fx.sound(gun.sound, at, { gain: gun.loud, far: 1500 });
  }
  private casing(gun: Gun, at: Vector3, forward: Vector3, side?: Vector3, soft = 1): void { const r = this.rng, right = side ?? new Vector3().crossVectors(forward, UP).normalize(); if (nearestEye(this.g, at).far > 25) return; this.fx.casing(at, right.clone().multiplyScalar(r.range(1.5, 2.7) * soft).add(new Vector3(0, r.range(0.9, 1.9) * soft, 0)).addScaledVector(forward, r.range(-0.7, 0.3)), { diameter: gun.brass[0], length: gun.brass[1], shell: gun.shell, along: forward }); }

  // ------------------------------------------------------------------------------------------------ the player's hands
  private has(a: string): boolean { return this.g.input.actionNames().includes(a); }
  private get able(): boolean { const p = this.g.player; return p.alive && !p.frozen && !p.vehicle; }
  /** Where the player's shots start and go: out of the lens, if the player carries it, so that the middle of the picture is what gets hit. */
  private line(): { from: Vector3; dir: Vector3 } {
    const p = this.g.player as unknown as Player, h = p.heading * RAD, t = p.pitch * RAD, dir = new Vector3(Math.sin(h) * Math.cos(t), Math.sin(t), -Math.cos(h) * Math.cos(t)), cam = this.g.cam.position, own = !!(this.g.cam as any).holder?.body && cam.distanceToSquared(p.head) < 1;
    return { from: own ? cam.clone() : p.head.clone(), dir };
  }

  /** Where one hears what his hands do: at the lens he carries. One that several share stands somewhere else. */
  private get close(): Vector3 { return shared(this.g) ? (this.g.player as unknown as Player).head : this.g.cam.position; }
  /** His hands shake the camera; one that several share only as far as he is near it. */
  private jolt(k: number): void { const { cam, player } = this.g; cam.shake(shared(this.g) ? k * Math.min(1, 1.5 / Math.max(0.5, cam.position.distanceTo(player.position))) : k); }

  step(dt: number): void {
    if (this.hidden.length) this.hidden = this.hidden.filter(({ o, until }) => { if (!o.parent) return false; if (this.g.time < until) return true; o.visible = true; return false; });
    const g = this.g, p = g.player as unknown as Player, c = this.now, gun = c?.gun ?? null, I = g.input as any, hands = this.hands; let can = this.able;
    this.tick++; if (p.far) { this.burn(dt); this.shown(dt, p, c); return; }
    if (p.wear !== this.worn) { this.worn = p.wear; hands?.dress(this.arms()); }
    this.wait = Math.max(0, this.wait - dt); this.heat = Math.max(0, this.heat - dt * 0.55); this.spin = Math.max(0, this.spin - dt);
    // The aim climbs with every shot and comes back most of the way.
    if (this.climb > 0) { const k = Math.min(this.climb, dt * 60); p.pitch = Math.min(85, p.pitch + k * 0.5); this.climb -= k * 0.5; this.settle += k * 0.28; if (this.climb < 0.01) this.climb = 0; } else if (this.settle > 0 && this.wait <= 0) { const k = Math.min(this.settle, dt * 5); p.pitch -= k; this.settle -= k; }
    this.change(dt);
    this.lamp(I, can);
    this.burn(dt); can &&= p.alive; // his own grenade may just have ended that
    this.draw(dt);
    if (!can || !c) { if (!p.alive) this.act = null; /* what he had begun he does not finish */ this.aiming = Math.max(0, this.aiming - dt * 5); p.aiming = false; this.focus(false); this.slack(); if (can) this.body(0, false); if (hands) { hands.aim = this.aiming; hands.use = 0; } this.show(dt); return; }

    const busy = !!this.act && !this.act.loose, run = p.speed > 3.1 && p.grounded, want = gun && this.has('aim') && I.held('aim') && !run && (!this.act || this.act.name === 'cycle') ? 1 : 0;
    this.aiming = clamp(this.aiming + (want - this.aiming > 0 ? dt * 5.5 : -dt * 6.5) * (want === this.aiming ? 0 : 1), 0, 1); p.aiming = want > 0;
    this.focus(want > 0);
    if (gun) {
      const pull = this.has('fire') && (gun.auto ? I.held('fire') : I.consume('fire', 0.16));
      if (pull && !busy && this.wait <= 0 && !(run && this.near < 0.5 && p.speed > 4)) { if (c.rounds > 0) this.pullTrigger(c, gun); else if (this.spin <= 0) { this.spin = 0.32; this.click(c); if (c.spare > 0 && !gun.auto) this.reload(c, gun); } }
      if (gun.auto && c.rounds === 0 && this.has('fire') && I.pressed('fire') && c.spare > 0 && !this.act) this.reload(c, gun);
      if (this.has('reload') && I.consume('reload', 0.2) && !busy) this.reload(c, gun);
      if (this.now === c) this.triggerFeel(gun, c.rounds > 0);
    } else if (this.now === c) this.tool(c, dt, I);
    if (this.has('melee') && I.consume('melee', 0.15) && !busy) this.blow(c, gun ? 30 : 34, gun ? 'thrust' : 'swing');
    if (this.grenades && this.has('grenade')) { I.quiet = true; const throws = I.consume('grenade', 0.15); I.quiet = false; if (throws && !busy) this.lob(); }
    if (this.bag.length > 1 && !busy) { const turn = (this.has('nextWeapon') && I.consume('nextWeapon', 0.15) ? 1 : 0) - (this.has('previousWeapon') && I.consume('previousWeapon', 0.15) ? 1 : 0); if (turn) this.next = this.bag[(this.bag.indexOf(c) + turn + this.bag.length) % this.bag.length]; }
    if (gun) this.smokes(dt);
    this.body(want, run);
    if (hands) { hands.aim = ease(this.aiming) * (1 - this.near); hands.run += ((run && !this.act ? 1 : 0) - hands.run) * Math.min(1, dt * 7); }
    this.show(dt);
  }
  /** One step of hands at another machine: what they hold, where it points, and the shots that were heard of. */
  private shown(dt: number, p: Player, c: Carried | null): void {
    this.wait = Math.max(0, this.wait - dt); this.heat = Math.max(0, this.heat - dt * 0.55); this.change(dt); this.lamp(this.g.input, false); this.draw(dt); if (!p.alive) { this.act = null; return; } this.goes(dt); if (!this.now) { this.body(0, false); return; }
    this.aiming = clamp(this.aiming + (p.aiming ? dt * 5.5 : -dt * 6.5), 0, 1); if (c?.gun && p.due > 0 && this.wait <= 0.03) { p.due--; const n = p.shots, at = p.heading; c.rounds++; this.blank = true; try { this.pullTrigger(c, c.gun); } finally { this.blank = false; p.shots = n; p.heading = at; } } // where the kick has turned him he says himself
    if (!c?.gun) p.due = 0; else this.smokes(dt); if (c && this.able && TOOLS[c.id]?.use === 'spray' && c.charge > 0 && this.has('fire') && (this.g.input as any).held('fire')) this.powder(c, dt); // only the copy that decides knows what he holds down, and there it counts
    this.body(p.aiming ? 1 : 0, p.speed > 3.1);
  }
  /** Smoke still comes out of a hot barrel. */
  private smokes(dt: number): void { if (this.heat > 0.35 && this.wait <= 0 && (this.smoke -= dt) <= 0) { this.smoke = 0.07; if (this.hands?.point('muzzle', v0) || this.fromBody('muzzle', v0)) this.fx.wisp(v0, Math.min(1, this.heat * 0.7)); } }
  /** His hands begin something: whoever sees or hears him from another copy is told, and does it there as well (`does`). */
  private begins(what: (typeof DEEDS)[number]): void { if (!this.blank) (this.g.player as unknown as Player).did.add(what); }
  /** Somebody at another machine has begun it: here his body moves the same way and it makes the same noise. Nothing comes of it here; whom a blow has met and what is left in his gun is told by itself. @internal */
  does(what: string): void {
    const c = this.now, was = this.blank; this.blank = true; try {
      if (what === 'reload') { if (c?.gun) { this.act = null; this.reload(c, c.gun); } } else if (what === 'thrust' || what === 'swing') { if (c) this.blow(c, 30, what); } else if (what === 'throw') this.pin();
      else if (what === 'click') { if (c) this.click(c); } else if (Object.hasOwn(NOISES, what)) this.noise(what as keyof typeof NOISES);
    } finally { this.blank = was; }
  }
  /** The rest of it: what is heard on the way, the case that flies out, what the blow strikes. How many are left in the gun stays as he has said. */
  private goes(dt: number): void {
    const a = this.act, c = this.now; if (!a) return; a.t += dt; const { rounds, spare } = c ?? { rounds: 0, spare: 0 }, was = this.blank; this.blank = true;
    try { while (a.at?.length && a.t >= a.at[0]![0]) a.at.shift()![1](); if (a.t >= a.seconds && this.act === a) { this.act = null; a.done?.(); } } finally { this.blank = was; if (c) { c.rounds = rounds; c.spare = spare; } }
  }
  /**
   * Something solid nearer than muzzle or torch reach: the arms fold, in about 0.15 s, before anything goes into the wall. The same for people with
   * something in their hands close to the lens; far away nobody sees it.
   */
  private draw(dt: number): void {
    const g = this.g, p = g.player as unknown as Player, who = p.person, { own } = this, c = this.now, held = c?.thing ?? (p.torch.on ? this.torchThing : null), l = this.line();
    if (this.tick % 2 === 0) this.wall = held && !p.vehicle ? this.tight(p.chest, l.dir, held, p.torch.on && held !== this.torchThing ? this.torchThing : null, own) : 0;
    this.near += (this.wall - this.near) * Math.min(1, dt * 16); if (this.hands) this.hands.near = this.near;
    if (p.torch.on && this.tick % 2) { const h = g.world.ray(l.from, l.dir, 14, { ignore: own as any }); this.sight += (Math.max(0.55, h?.distance ?? 14) - this.sight) * Math.min(1, dt * 18); }
    if (who) (who as any).body.fold = this.wall;
    const all = this.first && this.tick % 6 === 0 ? ((g as any).made?.get('people')?.all as Person[] | undefined) : undefined; if (!all) return;
    for (const q of all) {
      if (wearerOf(g, q)) continue; const b = (q as any).body, o = b && q.alive && !(q as any).aiming ? ((q as any).holding?.() as Object3D | null) : null; // whoever aims keeps aiming: a fighter with folded arms would never shoot
      if (!o || nearestEye(g, q.position).far > 8) { if (b) b.fold = 0; continue; }
      const h = q.heading * RAD; this.tight(v2.copy(q.position).setY(q.position.y + 1.25), v3.set(Math.sin(h), 0, -Math.cos(h)), null, null, [q, q.object], b, o);
    }
  }
  /** 0 there is room for what the hands hold, 1 none at all. Looks from the chest along the arms, on both sides. */
  private tight(chest: Vector3, dir: Vector3, held: Thing | null, second: Thing | null, ignore: unknown[], body?: { fold: number }, object?: Object3D): number {
    const long = held ? held.kind === 'long' : /rifle|gun|smg/.test(object!.name), reach = held ? (long ? 0.42 : 0.62) + Math.max(held.length, second ? 0.16 : 0) + Math.min(0.35, this.g.player.speed * 0.14) : long ? 1.1 : 0.85, side = v0.set(-dir.z, 0, dir.x).normalize().multiplyScalar(0.17);
    let room = reach; for (const k of second || !long ? [0, 1, -1] : [0, 1]) { const h = this.g.world.ray(v1.copy(chest).addScaledVector(side, k), dir, reach, { ignore: ignore as any }); if (h) room = Math.min(room, h.distance); }
    const f = room < reach ? clamp((reach - room) / (reach - 0.42), 0, 1) : 0; if (body) body.fold = f; return f;
  }
  private show(dt: number): void {
    const h = this.hands, p = this.g.player, a = this.act; h?.reset();
    if (a) { a.t += dt; const s = clamp(a.t / a.seconds, 0, 1); if (h) a.run(h.f, a.t, s); if (a.at) while (a.at.length && a.t >= a.at[0][0]) a.at.shift()![1](); if (a.t >= a.seconds && this.act === a) { this.act = null; a.done?.(); } } if (!h) return; // a magazine goes in whether or not there are arms to be seen
    const c = this.now; if (c?.gun && c.gun.action === 'self' && c.rounds === 0 && c.thing.parts.slide && !(a?.name === 'reload' && a.t > a.seconds * 0.8)) h.f.slide = Math.max(h.f.slide, 0.034);
    if (this.recoil > 0) { this.recoil = Math.max(0, this.recoil - dt); h.f.slide = Math.max(h.f.slide, 0.036 * hill(0.075 - this.recoil, 0, 0.012, 0.03, 0.075)); h.f.hammer = 1; h.f.trigger = 1; }
    if (c?.gun?.action === 'cylinder') h.f.cylinder[1] += this.turned;
    h.step(dt, p.heading, p.pitch);
  }
  private recoil = 0;
  private turned = 0;

  /** Puts one thing away and brings up the next. */
  private change(dt: number): void {
    const h = this.hands;
    if (this.next === undefined) { if (h && this.now) h.down = Math.max(0, h.down - dt * 3.1); return; }
    if (this.next === this.now) { this.next = undefined; return; }
    const quick = !this.now || this.g.time < 0.2;
    if (h && !quick && h.down < 1) { h.down = Math.min(1, h.down + dt * 4); return; }
    this.act = null; this.now = this.next; this.next = undefined; this.wait = this.g.time < 0.2 ? 0 : 0.36; this.turned = 0; this.feel = ''; this.slack();
    if (this.hung) { const who = this.g.player.person; try { who?.hold(null, 'right'); } catch { /* the body is gone */ } this.hung = null; if (who && !this.now) this.eases(who); }
    if (h) { h.take(this.g.player.person ? null : this.now?.thing ?? null); h.down = this.g.time < 0.2 ? 0 : 1; }
    if (this.now && this.g.time > 0.2) this.fx.sound(/^(pistol|long)$/.test(this.now.thing.kind) ? 'gun_handling' : 'cloth_move', this.close, { gain: 0.4 });
  }

  /** The same with a body: the person holds it, and points it where the player looks. A torch goes into the free hand. */
  private body(want: number, run: boolean): void {
    const p = this.g.player, who = p.person, c = this.now; if (!who) return; if (who !== this.bearer) { this.bearer = who; this.hung = this.hungLeft = null; } // another body: its hands are still empty
    const lit = p.torch.on && !this.onCamera && !(c && /^torch/.test(c.id)) ? this.torchThing : null, main = c?.thing ?? lit, side = c && c.thing.kind !== 'long' ? lit : null;
    if (this.hung !== (main?.object ?? null)) { this.hands?.take(null); this.hung = main?.object ?? null; who.hold(this.hung, 'right'); if (!main) this.eases(who); }
    if (this.hungLeft !== (side?.object ?? null)) { this.hungLeft = side?.object ?? null; who.hold(this.hungLeft, 'left'); }
    if (!main) return;
    const l = this.line(), guns = main.kind === 'pistol' || main.kind === 'long', points = guns || main === lit || /^torch/.test(main.id);
    // Seen from the forehead the gun comes up only for aiming. A camera on the chest sees nothing of it below that: there it is always up.
    try { const spec = (this.g.cam as any).holder?.motion?.spec, worn = spec === HOLDS.head, low = spec === HOLDS.chest ? 0.7 : 0.55; (who as any).ready = run ? 0 : guns ? low + (1 - low) * Math.max(want, !worn && (this.wait > 0 || this.heat > 0.1) ? 1 : 0) : points ? 0.6 : worn ? 1 : 0; who.aimAt(points && !run ? l.from.clone().addScaledVector(l.dir, 25) : null); } catch { /* bodies that cannot aim */ }
  }
  private bearer: Person | null = null;
  /** With nothing in his hands he points at nothing. */
  private eases(who: Person): void { try { who.ready = 0; who.aimAt(null); } catch { /* bodies that cannot aim */ } }
  /** A point of the thing in a body's hands: not of one that lies on the ground, or hangs from a body he no longer has. */
  private fromBody(name: string, at: Vector3, dir?: Vector3): boolean { const o = this.hung && this.now?.thing.points[name]; if (!o || this.g.player.person?.holding('right') !== this.hung) return false; o.updateWorldMatrix(true, false); at.setFromMatrixPosition(o.matrixWorld); dir?.set(0, 0, 1).transformDirection(o.matrixWorld); return true; }

  private focus(on: boolean): void {
    const cam = this.g.cam as any; if (shared(this.g)) return; // nobody turns the ring for one of them
    if (this.ring !== null && cam.focusOn !== this.ring) this.ring = null; // the game has turned it since: there it stays
    if (on && (this.tick % 6 === 0 || this.ring === null)) { if (this.ring === null && cam.focusOn !== null) return; const l = this.line(), h = this.g.world.ray(l.from, l.dir, 60, { ignore: this.own as any }); cam.focus((this.ring = clamp(h?.distance ?? 30, 1.2, 40))); } else if (!on && this.ring !== null) { this.ring = null; cam.focus(null); }
  }

  // ------------------------------------------------------------------------------------------------ shooting
  private pullTrigger(c: Carried, gun: Gun): void {
    const g = this.g, p = g.player as unknown as Player, r = this.rng, aim = ease(this.aiming), h = this.hands, l = this.line(), at = new Vector3(), out = new Vector3();
    if (this.act?.loose) { this.act = null; } p.shots++;
    if (!g.cheat.endless) c.rounds--; this.wait = 60 / gun.rate; this.recoil = 0.075; if (gun.action === 'cylinder') this.turned += Math.PI / 3;
    // Standing still and looking down the sights is worth ten times the shot from the hip on the run.
    const loose = 0.35 + (1 - aim) * 2.2 + p.speed * (0.35 + 0.25 * (1 - aim)) + this.heat * 1.5 + p.fear * 0.9 - (p.crouching ? 0.25 : 0);
    if (h?.root.visible) { h.place(); }
    const seen = (h?.point('muzzle', at, out) ?? false) || this.fromBody('muzzle', at, out);
    if (!seen) { at.copy(l.from).addScaledVector(l.dir, 0.6).y -= 0.12; out.copy(l.dir); }
    this.fx.muzzle(at, out, gun.flash * r.range(0.85, 1.15), gun.smoke, gun.light);
    this.bang(gun, at);
    const aimed = this.scatter(l.dir, Math.max(0.05, loose)); this.shoot(gun, l.from, aimed, p, 1, at);
    if (gun.action === 'self') this.eject(gun);
    // What it does to whoever fires it.
    const soft = p.crouching ? 0.8 : 1, k = gun.kick, first = this.heat < 0.12 ? 1.15 : 1;
    this.climb += k[0] * (0.75 + 0.35 * r.next()) * soft * first * (1 - 0.25 * aim); p.heading += r.bell(k[1] * 0.5) * soft; this.heat = Math.min(1.6, this.heat + 0.1 + k[0] * 0.07);
    this.jolt(gun.shake * (0.9 + 0.35 * r.next())); h?.kick(k[2] * (1 + 0.6 * (1 - aim)), k[0] * 0.9, r.bell(k[1]), r.bell(k[1] * 1.6));
    g.input.rumble({ strong: clamp(0.25 + gun.shake * 0.8, 0, 1), weak: clamp(0.35 + gun.shake * 0.5, 0, 1), rightTrigger: clamp(gun.shake, 0, 1), seconds: 0.05 + gun.shake * 0.1 });
    if (c.rounds === 0) this.feel = '';
    if (gun.action === 'pump' || gun.action === 'hand') this.cycle(gun);
  }
  private eject(gun: Gun, soft = 1): void { const at = new Vector3(); if (this.hands?.point('eject', at)) { const f = this.hands.world(new Vector3(0, 0, 1)), s = this.hands.world(new Vector3(-1, 0.25, 0)).normalize(); this.casing(gun, at, f, s, soft); } else if (this.fromBody('eject', at)) { const l = this.line(); this.casing(gun, at, l.dir, undefined, soft); } else { const l = this.line(); this.casing(gun, l.from.clone().addScaledVector(l.dir, 0.4).add(new Vector3(0, -0.15, 0)), l.dir, undefined, soft); } }
  private click(c: Carried): void { this.begins('click'); this.recoilClick(); this.fx.sound('gun_dry', this.close, { gain: 0.9 }); this.g.input.rumble({ weak: 0.25, seconds: 0.03 }); this.g.log(`click: ${c.id} is empty`); }
  private recoilClick(): void { this.hands?.kick(0, -0.25, 0, 0); }

  /** Pump or bolt after a shot. */
  private cycle(gun: Gun): void {
    const pump = gun.action === 'pump', s = 60 / gun.rate, from = pump ? 0.2 : 0.24;
    this.act = {
      name: 'cycle', t: 0, seconds: s, loose: false, at: [[from, () => { this.fx.sound(pump ? 'reload_shotgun' : 'reload_rifle', this.close, { gain: 0.9 }); }], [from + (s - from) * 0.42, () => { this.eject(gun, 0.75); this.g.input.rumble({ weak: 0.35, seconds: 0.05 }); }]],
      run: (f, t) => {
        const k = (t - from) / (s - from - 0.04);
        if (pump) { f.pump = 0.085 * hill(k, 0.05, 0.4, 0.5, 0.92); f.pose = [0, -0.012 * hill(k, 0, 0.3, 0.6, 1), 0.02 * hill(k, 0, 0.3, 0.6, 1), 3.5 * hill(k, 0, 0.35, 0.6, 1), 0, 5 * hill(k, 0, 0.3, 0.6, 1)]; return; }
        const b = hill(k, 0.18, 0.3, 0.72, 0.84), z = hill(k, 0.3, 0.46, 0.54, 0.72); f.bolt = [1.15 * b, 0.086 * z]; f.right.away = hill(k, 0, 0.18, 0.86, 1); f.right.at.set(-0.085 + 0.03 * b, 0.02 + 0.05 * b, -0.035 - 0.086 * z); f.pose = [0, -0.01, 0.012 * z, 2.5 * z, -2 * b, 4 * b];
      },
    };
  }

  private reload(c: Carried, gun: Gun): void {
    if (this.act || c.spare <= 0 || c.rounds >= gun.rounds) return;
    const h = this.hands, empty = c.rounds === 0, ear = () => this.close; this.begins('reload');
    try { (this.g.player.person as any)?.act?.('reload', { seconds: gun.feed === 'shells' ? gun.reload * Math.min(gun.rounds - c.rounds, c.spare) : gun.reload }); } catch { /* bodies without that movement */ }
    this.g.log(`reload: ${c.id}`);
    if (gun.feed === 'shells') {
      // One by one; a shot ends it.
      const port = new Vector3(0, -0.005, 0.15), place: HandPlace = { fingers: [-0.25, 0.75, 0.6], palm: [-0.9, 0.1, -0.3] }, s = gun.reload;
      const one = () => { this.act = { name: 'reload', t: 0, seconds: s, loose: true, at: [[s * 0.62, () => { this.fx.sound('gun_dry', ear(), { gain: 0.7 }); this.g.input.rumble({ weak: 0.2, seconds: 0.03 }); c.rounds++; c.spare--; }]], run: (f, _t, k) => { f.left.away = 1; f.left.place = place; f.left.close = 0.75; const low = hill(k, 0, 0.3, 0.32, 0.56); f.left.at.copy(port).add(v0.set(0.05, -0.33, -0.13).multiplyScalar(low)).add(v1.set(0, 0, 0.05 * hill(k, 0.56, 0.7, 0.72, 0.9))); f.pose = [-0.01, 0.045, 0.045, 9 + 2 * Math.sin(k * 6.28), 5, 27]; }, done: () => { if (c.rounds < gun.rounds && c.spare > 0 && this.now === c) one(); else if (empty && gun.action === 'pump') this.cycle(gun); } }; };
      one(); return;
    }
    const T = gun.reload, fill = () => { const n = Math.min(gun.rounds - (gun.feed === 'cylinder' ? 0 : c.rounds), c.spare); if (gun.feed === 'cylinder') { c.spare -= n; c.rounds = n; } else { c.spare -= n; c.rounds += n; } this.feel = ''; };
    if (gun.feed === 'cylinder') {
      const drum = new Vector3(0.05, 0.03, 0.055), place: HandPlace = { fingers: [-0.75, 0.2, 0.6], palm: [-0.5, 0.2, -0.8] };
      this.act = { name: 'reload', t: 0, seconds: T, at: [[T * 0.08, () => this.fx.sound('gun_dry', ear(), { gain: 0.7 })], [T * 0.26, () => { const at = new Vector3(); if (!h?.point('eject', at)) at.copy(ear()).add(v0.set(0, -0.3, 0)); for (let i = 0; i < gun.rounds; i++) this.fx.casing(at.clone().add(new Vector3(this.rng.range(-0.012, 0.012), 0, this.rng.range(-0.012, 0.012))), new Vector3(this.rng.range(-0.25, 0.25), -0.5, this.rng.range(-0.25, 0.25)), { diameter: gun.brass[0], length: gun.brass[1] }); this.fx.sound('gun_casing', at, { gain: 0.8 }); }], [T * 0.68, () => { fill(); this.turned = 0; this.fx.sound('gun_dry', ear(), { gain: 0.8, rate: 0.8 }); }], [T * 0.84, () => { this.fx.sound('reload_pistol', ear(), { gain: 0.7, rate: 1.2 }); this.g.input.rumble({ weak: 0.4, seconds: 0.05 }); }]],
        run: (f, _t, k) => { f.cylinder[0] = hill(k, 0.05, 0.12, 0.8, 0.86); const up = hill(k, 0.13, 0.22, 0.32, 0.4), low = hill(k, 0.4, 0.55, 0.76, 0.84); f.pose = [-0.03, 0.055 * hill(k, 0, 0.12, 0.85, 1), 0.07 * hill(k, 0, 0.12, 0.85, 1), 58 * up - 32 * low, 14 * hill(k, 0, 0.12, 0.85, 1), -16 * hill(k, 0, 0.12, 0.85, 1)]; f.left.away = hill(k, 0, 0.08, 0.9, 1); f.left.place = place; const away = hill(k, 0.32, 0.45, 0.48, 0.64); f.left.at.copy(drum).add(v0.set(0.1, -0.36, -0.14).multiplyScalar(away)); f.left.close = 0.7; } };
      return;
    }
    // A magazine: out, the next one from the belt, in, and the bolt goes home.
    const mag = c.thing.parts.mag, pistol = c.thing.kind === 'pistol', way = pistol ? new Vector3(0, -0.93, -0.36) : new Vector3(0, -1, 0.06), foot = pistol ? new Vector3(0.004, -0.075, -0.026) : magFoot(c.thing), hold: HandPlace = pistol ? { fingers: [-0.55, 0.55, 0.63], palm: [-0.1, 0.8, -0.5], off: 0.012 } : { fingers: [-0.72, 0.25, 0.64], palm: [-0.66, 0.25, -0.7], off: 0.006 }, slideAt = pistol ? new Vector3(0.012, 0.075, -0.012) : new Vector3(0.03, (c.thing.points.eject?.position.y ?? 0.1) - 0.01, (c.thing.points.eject?.position.z ?? 0.12) - 0.02), slideHand: HandPlace = pistol ? { fingers: [-0.8, 0.05, 0.6], palm: [0.1, -1, 0] } : { fingers: [-0.35, 0.3, 0.9], palm: [-1, 0, -0.2] }, rack = empty || !pistol;
    this.act = {
      name: 'reload', t: 0, seconds: rack ? T : T * 0.86,
      at: [[T * 0.17, () => { this.fx.sound(pistol ? 'reload_pistol' : 'reload_rifle', ear(), { gain: 0.9 }); }], [T * 0.27, () => { if (mag) this.dropMag(mag); }], [T * 0.62, () => { fill(); this.g.input.rumble({ strong: 0.15, weak: 0.4, seconds: 0.05 }); if (!pistol) this.fx.sound('reload_rifle', ear(), { gain: 0.9 }); }], ...(rack ? [[T * 0.79, () => { this.g.input.rumble({ strong: 0.25, weak: 0.5, seconds: 0.06 }); }] as [number, () => void]] : [])],
      run: (f, _t, k0) => {
        const k = rack ? k0 : k0 * 0.86, on = hill(k, 0, 0.12, 0.86, 1), out = ramp(k, 0.15, 0.25), back = 1 - ramp(k, 0.4, 0.575), low = Math.min(out, back), push = hill(k, 0.575, 0.62, 0.64, 0.68), r = rack ? hill(k, 0.68, 0.755, 0.86, 0.9) : 0;
        f.pose = pistol ? [-0.012 * on, 0.05 * on + 0.012 * push, 0.055 * on, 13 * on + 4 * push, 7 * on, -24 * on + 26 * r] : [-0.035 * on, 0.075 * on + 0.014 * push, -0.02 * on, 13 * on + 3 * push, 5 * on, -26 * on + 30 * r];
        f.magGone = k > 0.27 && k < 0.42; f.mag = way.clone().multiplyScalar(k < 0.27 ? DRAWN * out : 0.34 * back);
        f.left.away = k < 0.86 ? ramp(k, 0, 0.12) : 1 - ramp(k, 0.88, 1); f.left.place = hold; f.left.close = 0.55 + 0.35 * hill(k, 0.1, 0.16, 0.62, 0.7);
        f.left.at.copy(foot).addScaledVector(way, k < 0.27 ? DRAWN * out : 0.34 * back).add(v0.set(0.07, -0.16, -0.14).multiplyScalar(hill(k, 0.25, 0.38, 0.4, 0.5)));
        if (r > 0 || (rack && k > 0.68)) { const m = ramp(k, 0.68, 0.74); f.left.at.lerp(slideAt, m).add(v1.set(0, 0, -0.045 * hill(k, 0.755, 0.8, 0.82, 0.86))); if (m > 0.5) f.left.place = slideHand; f.left.close = 0.8; if (pistol) f.slide = Math.max(0.034 * (1 - ramp(k, 0.82, 0.84)), 0.036 * hill(k, 0.755, 0.79, 0.81, 0.83)); }
      },
    };
  }
  /** The empty magazine falls out of the picture: from where the hand has drawn it out to, for on this very step it is the next one, still at the belt and out of sight. */
  private dropMag(mag: Object3D): void {
    const h = this.hands, next = h?.f.mag ?? null; if (h && next) { h.f.magGone = false; h.f.mag = next.clone().setLength(DRAWN); } h?.place(); if (h && next) { h.f.magGone = true; h.f.mag = next; } // where they are now, not in the last picture: whether it falls draws from the same chance as the shots, and a run without pictures would go another way
    const o = mag.clone(true); mag.updateWorldMatrix(true, false); if (!h?.root.visible && !this.hung?.parent) return; mag.matrixWorld.decompose(o.position, o.quaternion, o.scale); o.name = 'empty magazine'; this.g.scene.add(o); this.g.world.tumble(o, { mass: 0.3, surface: 'metal', bounce: 0.18, velocity: new Vector3(this.rng.range(-0.3, 0.3), -0.8, this.rng.range(-0.3, 0.3)), spin: new Vector3(this.rng.range(-5, 5), 0, this.rng.range(-5, 5)) }); this.empties.push(o); if (this.empties.length > 5) this.empties.shift()!.removeFromParent(); }
  private empties: Object3D[] = [];

  /** Whether the pad hums because he sprays, and whether its triggers feel like a gun's. */
  private hums = false; private springs = false;
  /** Nothing in his hands does that any longer: the pad is at rest. In a vehicle the triggers are the vehicle's. */
  private slack(): void { const { dualsense: ds } = this.g.input as any; if (this.hums) { this.hums = false; this.g.input.hum('spray', 0, 0); } if (this.springs) { this.springs = false; this.feel = ''; if (!this.g.player.vehicle) for (const side of ['R2', 'L2']) ds?.trigger(side, TriggerEffect.off()); } }
  /** Adaptive triggers, for players who switched them on. */
  private triggerFeel(gun: Gun, loaded: boolean): void { const { dualsense: ds, extras } = this.g.input as any; extras?.add('adaptive triggers'); if (!ds?.on) return; const key = `${gun.sound}${loaded}`; if (key === this.feel) return; this.feel = key; this.springs = true; ds.trigger('R2', !loaded ? TriggerEffect.feedback({ from: 3, strength: 2 }) : gun.auto ? TriggerEffect.vibration({ from: 4, strength: Math.min(8, Math.round(3 + gun.shake * 8)), hertz: Math.round(gun.rate / 60) }) : TriggerEffect.weapon({ from: 2, to: 5, strength: Math.min(8, Math.round(4 + gun.shake * 4)) })); ds.trigger('L2', TriggerEffect.feedback({ from: 2, strength: 2 })); }

  // ------------------------------------------------------------------------------------------------ blows, grenades, tools
  private blow(c: Carried, damage: number, how: 'thrust' | 'swing'): void {
    this.begins(how); this.play('punch'); const heavy = TOOLS[c.id]?.damage, s = how === 'swing' ? 0.62 : 0.46; this.fx.sound('cloth_move', this.close, { gain: 0.7 });
    this.act = { name: 'blow', t: 0, seconds: s, at: [[s * 0.36, () => this.land(heavy ?? damage, how)]], run: (f, _t, k) => { const wind = hill(k, 0, 0.22, 0.24, 0.36), go = hill(k, 0.24, 0.42, 0.5, 1); f.pose = how === 'swing' ? [0.1 * wind - 0.24 * go, 0.14 * wind - 0.02 * go, 0.12 * wind - 0.22 * go, 38 * wind - 62 * go, -34 * wind + 58 * go, 20 * wind - 48 * go] : [-0.05 * go, 0.03 * wind + 0.05 * go, 0.09 * wind - 0.24 * go, 10 * wind + 16 * go, 8 * wind - 30 * go, -30 * go]; } };
  }
  /** A worn body makes the movement too. */
  private play(name: string): void { try { (this.g.player.person as any)?.acts?.(name); } catch { /* bodies that do not know it */ } }
  private land(damage: number, how: 'thrust' | 'swing'): void {
    const g = this.g, l = this.line(), p = g.player, own = this.beside(this.own, p); let h: Hit | null = null;
    for (const a of [0, 9, -9, 18, -18]) { const d = l.dir.clone().applyAxisAngle(UP, a * RAD), x = g.world.ray(l.from, d, how === 'swing' ? 1.75 : 1.4, { ignore: own }); if (x && (!h || (x.person && !h.person))) h = x; }
    if (!h) return;
    this.jolt(0.45); g.input.rumble({ strong: 0.8, weak: 0.4, seconds: 0.09 }); this.hands?.kick(0.03, 2, 0, 2);
    if (h.person) { if (!h.person.alive) (h as Struck).late = true; this.hurt(h, h.person, damage, l.from, p); this.fx.sound('punch', h.point, { gain: 1 }); if (damage > 40) this.fx.burst('blood', h.point, { direction: h.normal, size: 0.6 }); }
    else { const f = h.surface; if (f === 'glass') { this.fx.burst('glass', h.point, { direction: l.dir, size: 1 }); this.fx.sound('glass_break', h.point); if (!this.shows) this.shatter(h); } else if (f === 'wood') { this.fx.burst('splinters', h.point, { direction: h.normal, size: 0.7 }); this.fx.sound('impact_wood', h.point); } else { this.fx.burst('dust', h.point, { direction: h.normal, size: 0.25, surface: f }); this.fx.sound(f === 'metal' ? 'impact_metal' : 'impact_thud', h.point); } if (!this.shows) this.bump(h, l.dir, 4); }
    if (!this.shows) for (const fn of this.listeners) fn(h, p); else if (!h.person && !bodywork(h)) this.met(l.from, h.point);
  }
  /** A pane that is one mesh of its own falls out of its frame. */
  private shatter(h: Hit): void { const m = h.object as Mesh | null, mat = m && (Array.isArray(m.material) ? m.material[0] : m.material); if (!m || !(m as any).isMesh || (m as any).isInstancedMesh || !(mat as any)?.userData?.glass) return; m.geometry.computeBoundingSphere(); if (m.geometry.boundingSphere!.radius < 1.6) this.g.world.remove(m); }

  private lob(): void {
    const c = this.bag.find((x) => x.id === 'grenade'); if (!c || c.rounds + c.spare <= 0) return;
    const inHand = this.now === c; this.begins('throw'); this.pin();
    this.act = { name: 'throw', t: 0, seconds: 1.05, at: [[0.56, () => { if (c.rounds > 0) c.rounds--; else c.spare--; if (!c.rounds && c.spare) { c.spare--; c.rounds = 1; } this.release(); if (!c.rounds) this.out(c); }]], run: (f, t) => { if (inHand) { const w = hill(t, 0, 0.34, 0.4, 0.56), go = hill(t, 0.42, 0.58, 0.66, 1); f.pose = [0.08 * w - 0.1 * go, 0.2 * w + 0.16 * go, 0.26 * w - 0.34 * go, 50 * w - 40 * go, 0, 0]; } else { f.pose = [0.06, -0.12, 0.05, -14, 0, 0].map((x) => x * hill(t, 0, 0.18, 0.78, 1.05)) as Frame['pose']; f.left.camera = true; f.left.away = hill(t, 0.02, 0.2, 0.8, 1.05); f.left.place = { fingers: [0.15, 0.4, -1], palm: [0.5, 0, -1] }; const w = ramp(t, 0.1, 0.4), go = ramp(t, 0.42, 0.6); f.left.at.set(-0.26 + 0.16 * go, -0.3 + 0.24 * w + 0.02 * go, -0.18 + 0.1 * w - 0.42 * go); f.left.grip = go > 0.6 ? openHand() : fist(); f.left.close = go > 0.6 ? 1 : 0.6; } } };
  }
  private pin(): void { this.play('throw'); this.fx.sound('grenade_pin', this.close, { gain: 1 }); this.g.log('grenade thrown'); }
  private release(): void {
    const l = this.line(), v = l.dir.clone().multiplyScalar(12.5), side = new Vector3().crossVectors(l.dir, UP).normalize(), out = l.dir.clone().multiplyScalar(0.45).addScaledVector(side, -0.12), far = out.length();
    const wall = this.g.world.ray(l.from, out, far + 0.08, { people: false, vehicles: 'block' }), from = l.from.clone().addScaledVector(out, wall ? Math.max(0, wall.distance - 0.08) / far : 1); v.y += 4.2; v.add((this.g.player as unknown as Player).velocity); // close to a wall it leaves his hand on this side of it
    if (follows(this.g)) ((this.g as any).link as Link).ask('throw', this.g.player.n, from.x, from.y, from.z, v.x, v.y, v.z); else tells(this.g, 'throw', this.g.player.n, from, v); this.thrown(from, v);
  }
  /** A grenade is on its way. On a copy that is told it lies there until it is told of the blast, or is gone after a while without one: the throw was not granted. @internal */
  thrown(from: Vector3, v: Vector3): void {
    const g = this.g, items = (g as any).assets, o = items.source.items.grenade && items.has('grenade') ? makeThing('grenade', items.get('grenade', 'model', 'weapons'), 0.4).object : new Object3D(); o.name = 'live grenade'; o.position.copy(from); g.scene.add(o); g.world.tumble(o, { mass: 0.4, surface: 'metal', bounce: 0.32, velocity: v, spin: new Vector3(this.rng.range(-9, 9), this.rng.range(-4, 4), this.rng.range(-9, 9)) });
    this.live.push({ object: o, left: 3.4 });
  }
  private burn(dt: number): void { for (const l of [...this.live]) if ((l.left -= dt) <= 0) this.explode(l); }
  private explode(l: { object: Object3D; left: number }): void { const told = follows(this.g); if (told && l.left > -4) return; this.live = this.live.filter((x) => x !== l); const at = l.object.position.clone(); at.y += 0.06; this.g.world.remove(l.object); if (!told) this.blast(at, 1, this.g.player); }
  /** An explosion with all it does: 1 = hand grenade, 3 = a car. */
  blast(at: Vector3, size = 1, by?: unknown): void {
    const g = this.g, reach = 9 * size; tells(g, 'blast', at, size, by ?? null); this.fx.burst('explosion', at, { size });
    if (follows(g)) { for (const p of playersOf(g)) if (p === by) { const w = ofPlayer(g, p, 'weapons') as Weapons | undefined, his = w?.live.find((x) => x.object.position.distanceTo(at) < 8); if (his) { w!.live = w!.live.filter((x) => x !== his); g.world.remove(his.object); } } return; } // the one that has lain there longest; whom it hurts and what it throws about is decided elsewhere, and told from there
    const eye = at.clone(), struck = (point: Vector3, distance: number, p: Person | null): void => { const h: Hit = { point, normal: at.clone().sub(point).normalize(), distance, surface: 'flesh', object: p?.object ?? null, person: p, vehicle: null }; for (const fn of this.listeners) fn(h, by); }; eye.y += 0.25;
    for (const p of (g as any).made?.get('people') ? [...g.people.all] : []) { const c = p.position.clone(); c.y += 1.1; const d = c.distanceTo(at); if (!(d < reach && p.alive && p.object.visible && !wearerOf(g, p) && g.world.sees(eye, c)) || this.safe(p, by)) continue; if ((p as Figure).child) { (p as Figure).frightened(at); continue; } // it passes children by as shots do, and they run
      p.hit(170 * size * Math.max(0, 1 - d / reach) ** 1.4, at, c); struck(c, d, p); }
    for (const car of (g as any).made?.get('vehicles') ? [...g.vehicles.all] : []) { const d = car.position.distanceTo(at); if (d < reach) (car as any).hit?.(90 * size * (1 - d / reach), at, car.position.clone().sub(at)); }
    for (const p of presentOf(g)) { const me = p.position.clone(); me.y += 1.1; const d = me.distanceTo(at); if (d < reach && p.alive && !(p.figure as Figure | null)?.child && g.world.sees(eye, me) && !this.safe(p, by)) { (p.figure as Figure | null)?.noted(); p.hurt(150 * size * Math.max(0, 1 - d / reach) ** 1.5, at); struck(me, d, p.figure); } }
    // What stands about flies: in the open, in a room as far as the blast gets to it, and on a deck.
    const items = (g as any).assets.source.items, light: Object3D[] = [], look = (o: Object3D): void => { for (const c of o.children) { if (!c.visible || c === this.hands?.root || c.name === 'hands' || c.userData.person || c.userData.vehicle) continue; const it = c.name && items[c.name]; if (it?.kind === 'model' && it.data?.size && Math.max(...it.data.size) <= 0.7) light.push(c); else if (c.children.length && !(c as any).isBone) look(c); } }; look(g.scene);
    for (const o of light) { const q = o.getWorldPosition(new Vector3()), far = q.distanceTo(at); if (far < reach * 0.7 && (o.parent === g.scene || (g.world.sees(eye, v0.copy(q).setY(q.y + 0.1), [o]) && this.stands(o)))) g.world.tumble(o, { mass: 1, velocity: q.sub(at).normalize().multiplyScalar(7 * size * (1 - far / reach)).add(new Vector3(0, 3.5 * size, 0)), spin: new Vector3(this.rng.range(-9, 9), this.rng.range(-9, 9), this.rng.range(-9, 9)) }); }
  }

  private tool(c: Carried, dt: number, I: any): void {
    const use = TOOLS[c.id]?.use ?? (/club/.test(c.thing.kind) ? 'swing' : 'talk'), fire = this.has('fire'), held = fire && I.held('fire'), h = this.hands;
    if (use === 'swing') { if (fire && I.consume('fire', 0.15) && !this.act) this.blow(c, TOOLS[c.id]?.damage ?? 34, 'swing'); return; }
    if (use === 'throw') { if (fire && I.consume('fire', 0.15) && !this.act) this.lob(); return; }
    if (h) h.use += ((held && use !== 'film' && use !== 'light' ? 1 : 0) - h.use) * Math.min(1, dt * 8);
    if (use === 'talk') { if (fire && (I.pressed('fire') || I.released?.('fire')) && c.id === 'radio') this.noise('talk'); return; }
    if (use === 'film') { if (fire && I.consume('fire', 0.15)) this.noise('film'); return; }
    if (use === 'spray' && held && c.charge > 0) { this.powder(c, dt); this.hums = true; this.g.input.hum('spray', 0.12, 0.3); this.jolt(0.02); } else if (this.hums) this.slack();
  }
  /** One step of spraying: powder in the air, and what burns there burns less. */
  private powder(c: Carried, dt: number): void {
    const h = this.hands, l = this.line(), from = l.from.clone().addScaledVector(l.dir, 0.5); c.charge -= dt / 14; this.spray += dt * 34; h?.place(); if (h?.root.visible) from.copy(h.where).add(v0.set(0.1, -0.2, -0.62).applyQuaternion(h.root.quaternion));
    const d = l.from.clone().addScaledVector(l.dir, 4).sub(from).normalize(); while (this.spray > 1) { this.spray--; this.fx.powder(from, d); } this.fx.douse(l.from, l.dir, dt);
  }

  private noise(what: keyof typeof NOISES): void { this.begins(what); const [id, gain] = NOISES[what]; this.fx.sound(id, this.close, { gain }); }

  // ------------------------------------------------------------------------------------------------ light in the hand
  /** Is the player's lamp the small one on his camera (action/player.ts)? Then nothing shines from his hand, unless he holds a torch as well. */
  private get onCamera(): boolean { return this.g.player.torch.at === 'camera' && !(this.now && /^torch/.test(this.now.id)); }
  private lamp(I: any, can: boolean): void {
    const p = this.g.player, c = this.now, own = !!c && /^torch/.test(c.id), t = p.torch, hands = this.hands; if (this.onCamera) { this.beam.shine(0, 0); return; }
    if (can && this.has('light') && (own || this.torchThing || this.usesTorch) && (I.consume('light', 0.15) || (own && this.has('fire') && I.consume('fire', 0.15)))) { if (t.on || t.battery > 0) t.on = !t.on; this.noise('switch'); }
    if (t.on || (p as any).hasTorch) this.usesTorch = true;
    // A torch of its own when the hands hold something else, or nothing.
    if (this.usesTorch && !own && !this.torchThing) { const a = (this.g as any).assets, id = ['torch', 'torch_old'].find((x) => a.source.items[x] && a.has(x)); if (id) { this.torchThing = makeThing(id + ' ', a.get(id, 'model', 'weapons'), 0.8); this.torchGlow = lens(this.torchThing.object); } }
    const alone = this.usesTorch && !own && !c && !this.next, beside = this.usesTorch && !own && c && c.thing.kind !== 'long';
    if (hands && !p.person) { if (alone && this.torchThing && hands.thing !== this.torchThing) { hands.second(null); hands.take(this.torchThing); } if (alone) hands.down = Math.max(0, hands.down - 0.05); const want = beside && this.torchThing && hands.thing ? this.torchThing : null; if (hands.other !== want && hands.thing !== this.torchThing) hands.second(want); }
    const power = t.on ? Math.max(0.002, t.battery) : 0; this.beam.shine(power, this.g.time); c?.glow?.(power > 0 ? 1 : 0); this.torchGlow?.(power > 0 ? 1 : 0);
  }
  private usesTorch = false;

  /** How far away is what the player looks at. The torch points there: held parallel to the look, its hot spot would miss a wall at arm's length. */
  private sight = 14;
  /** Once per picture: the hands go where the camera has gone, and the light with them. */
  frame(): void {
    const h = this.hands, p = this.g.player; h?.place();
    if (!p.torch.on || this.onCamera) return;
    this.point(); this.clear(this.beam.position);
  }
  /**
   * The light starts on the player's side of every wall, at least 12 cm in front of it: a torch whose glass touches a wall lights nothing.
   * First from the chest to the torch, then along the beam.
   */
  private clear(at: Vector3): void {
    const p = this.g.player as unknown as Player, W = this.g.world, o = { ignore: this.own as any }, d = v0.copy(at).sub(p.chest), far = d.length(); if (far < 0.01) return; d.divideScalar(far);
    const h = W.ray(p.chest, d, far + 0.12, o); if (h) at.copy(p.chest).addScaledVector(d, Math.max(0, h.distance - 0.12));
    const ahead = v1.set(0, 0, 1).applyQuaternion(this.beam.quaternion), side = v3;
    // Beside a cupboard or a door frame a little to the other side, or all of the light falls on its edge.
    if (this.wall > 0) for (const s of [1, -1]) for (const k of [0.7, 0]) { side.set(-ahead.z * s, 0, ahead.x * s).normalize().addScaledVector(ahead, k).normalize(); const edge = W.ray(at, side, 0.1, o); if (edge) at.addScaledVector(side, edge.distance - 0.1); }
    const wall = W.ray(at, ahead, 0.12, o); if (wall) at.addScaledVector(ahead, wall.distance - 0.12);
  }
  private point(): void {
    const h = this.hands, p = this.g.player;
    const c = this.now, b = this.beam, l = this.line(), far = l.from.clone().addScaledVector(l.dir, this.sight), at = new Vector3(), out = new Vector3(), own = c && /^torch/.test(c.id) ? c.thing : this.torchThing, lit = own?.points.beam;
    if (h?.root.visible && lit && (h.thing === own || h.other === own)) { lit.updateWorldMatrix(true, false); at.setFromMatrixPosition(lit.matrixWorld); out.set(0, 0, 1).transformDirection(lit.matrixWorld); b.position.copy(at).addScaledVector(out, 0.012); if (this.near > 0.01) out.lerp(v0.copy(far).sub(b.position).normalize(), this.near); b.lookAt(v0.copy(b.position).add(out)); }
    else if (h?.root.visible && h.thing) { const g2 = h.thing.points.grip2 ?? h.thing.object; g2.updateWorldMatrix(true, false); out.set(0, 0, 1).transformDirection(h.thing.object.matrixWorld); b.position.setFromMatrixPosition(g2.matrixWorld).addScaledVector(out, 0.16).add(v0.set(0, -0.045, 0)); out.lerp(v0.copy(far).sub(b.position).normalize(), this.near); /* a gun that points at the floor in front of a wall: its lamp keeps lighting the way */ b.lookAt(v0.copy(b.position).add(out)); }
    // Out of a hand that hangs down, strikes or reloads it would only light the own leg: then it comes from in front of the chest.
    else if (lit && own!.object.parent && (this.hung === own!.object || (this.hungLeft === own!.object && c?.thing.kind === 'pistol' && !this.act))) { lit.updateWorldMatrix(true, false); b.position.setFromMatrixPosition(lit.matrixWorld).addScaledVector(l.dir, 0.012); b.lookAt(far); }
    else { const side = v1.set(Math.cos(p.heading * RAD), 0, Math.sin(p.heading * RAD)), cam = this.g.cam as any, film = cam.holder?.body && !p.person; if (film) { b.position.copy(cam.position).addScaledVector(side, -0.17).add(v0.set(0, -0.2, 0)).addScaledVector(l.dir, 0.12); if (!this.lag) this.lag = l.dir.clone(); this.lag.lerp(l.dir, 0.22).normalize(); b.lookAt(v0.copy(b.position).addScaledVector(this.lag, 10).add(v1.set(Math.sin(this.g.time * 1.3), Math.sin(this.g.time * 1.7 + 1), Math.sin(this.g.time * 1.1 + 2)).multiplyScalar(0.12))); } else { b.position.copy(p.chest).addScaledVector(side, this.hungLeft ? -0.2 : 0.18).addScaledVector(l.dir, 0.5 - 0.3 * this.near); b.position.y += 0.12 * this.near; b.lookAt(far); } }
  }
  private lag: Vector3 | null = null;
  /** His bare arms are for his own eyes: the others see his body holding the same thing. */
  unseen(view: unknown): Object3D[] { return this.hands && view !== this.g.engine.view ? [this.hands.root] : []; }
  end(): void { this.slack(); this.hands?.remove(); this.beam.removeFromParent(); }
}
const UP = new Vector3(0, 1, 0), v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3();
/** Metres a hand draws the empty magazine out before it lets go of it. */
const DRAWN = 0.13;
/** Where the hand takes a long magazine: its lower half. */
function magFoot(t: Thing): Vector3 { const m = t.parts.mag, lo = new Vector3(1e9, 1e9, 1e9), hi = new Vector3(-1e9, -1e9, -1e9); if (!m) return new Vector3(0, -0.04, 0.12); m.traverse((o: any) => { if (o.isMesh) { o.geometry.computeBoundingBox(); lo.min(o.geometry.boundingBox.min); hi.max(o.geometry.boundingBox.max); } }); return new Vector3((lo.x + hi.x) / 2, lo.y + (hi.y - lo.y) * 0.34, (lo.z + hi.z) / 2 + 0.01).add(m.position); }
