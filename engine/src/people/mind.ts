import { type Matrix4, Vector3 } from 'three/webgpu';
import type { Game, Place, Squad, Target } from '../contract.ts';
import { gunNamed, gunOf } from '../action/guns.ts';
import { fail, options } from '../core/errors.ts';
import { J } from './rig.ts';
import type { People } from './index.ts';
import type { Person } from './person.ts';
import type { World } from '../world/index.ts';
import { SMALL } from './small.ts';

/** What each kind of weapon asks of the one who holds it. */
interface Arm { id: string; long: boolean; rounds: number; burst: [number, number]; every: number; pause: [number, number]; near: number; far: number; spread: number; reload: number }
const ARMS: Record<string, Omit<Arm, 'id'>> = {
  pistol: { long: false, rounds: 15, burst: [1, 3], every: 0.3, pause: [0.4, 1.1], near: 3, far: 16, spread: 0.02, reload: 2.1 },
  revolver: { long: false, rounds: 6, burst: [1, 2], every: 0.5, pause: [0.5, 1.2], near: 3, far: 14, spread: 0.022, reload: 3.4 },
  smg: { long: true, rounds: 30, burst: [3, 7], every: 0.085, pause: [0.5, 1.2], near: 4, far: 24, spread: 0.03, reload: 2.4 },
  rifle: { long: true, rounds: 30, burst: [2, 4], every: 0.1, pause: [0.6, 1.5], near: 7, far: 55, spread: 0.012, reload: 2.7 },
  rifle_bolt: { long: true, rounds: 5, burst: [1, 1], every: 1, pause: [1.7, 2.8], near: 9, far: 80, spread: 0.007, reload: 3.6 },
  shotgun: { long: true, rounds: 6, burst: [1, 1], every: 0.9, pause: [1.1, 1.9], near: 3, far: 17, spread: 0.04, reload: 4 },
  machine_gun: { long: true, rounds: 100, burst: [6, 14], every: 0.09, pause: [0.8, 1.8], near: 8, far: 60, spread: 0.022, reload: 5 },
};
const armOf = (id: string): Arm => ({ id, ...ARMS[id in ARMS ? id : /shotgun/.test(id) ? 'shotgun' : /bolt|sniper|hunting/.test(id) ? 'rifle_bolt' : /smg|sub/.test(id) ? 'smg' : /machine/.test(id) ? 'machine_gun' : /rifle|ak|m16/.test(id) ? 'rifle' : /revolver/.test(id) ? 'revolver' : 'pistol'] });

export interface FightOptions {
  /** Whom they fight: whoever plays (the usual), people, a squad, or a list of these. Whoever shoots at them is added by itself. */
  against?: Target | Squad | readonly (Target | Squad)[];
  /** Any id from `./gecam find gun`; 'pistol'. */
  weapon?: string;
  /** 0..1, usually 0.5: aim, reaction, reloading. Of his shots at a man who stands 10 m away 20 % hit at 0, 40 % at 0.5, 70 % at 1; in the first second and a half fewer, and fewer when either of them moves. */
  skill?: number;
  /**
   * 0..1, usually 0.6. Aimed at from 5 m they give up after 3 s at 0, 6 s at 0.2, 13 s at 0.4, half a minute at 0.6, never above 0.65. Two or three hits, near misses and
   * friends who fall are too much for them up to about 0.8; above that they fight until badly hurt (40 health). Giving up: hands up or on the knees, weapon on the ground; far from everybody they run instead.
   */
  courage?: number;
  /** Shout and give 1.3 to 2.4 s before the first shot: usual below courage 0.85. `false` for an ambush. */
  warns?: boolean;
  /** Stays at his post: a window, sandbags, a corner. Ducks for 1 to 2.5 s, comes up for 1.5 to 3 s to shoot, now and then a step to the side. Without it he looks for cover near by, and later for you. */
  hold?: boolean;
  /** Runs in from there to where he stands now, and only then fights: over the yard, up the stairs, round the corner. */
  from?: Place;
}
export interface FearOptions { /** Whom they are afraid of. */ of: Target | readonly Target[]; /** 0..1, usually 0.35: how long they stand it before the hands go up. */ courage?: number }
export interface Enemy { who: Target; notice: number; seen: boolean; at: Vector3; last: number; first: number }
/** A place where the enemy cannot see one, and the step out of it from which one sees him. `low`: one has to duck there. */
export interface Cover { at: Vector3; out: Vector3; low: boolean }
const eye = new Vector3(), aim = new Vector3(), v = new Vector3(), w = new Vector3(), from = new Vector3();
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** How a living target looks to others: where chest and head are, whether it stands, whether it is still a danger. */
export function chestOf(t: Target, out: Vector3): Vector3 { const p = t as any; if (p.chest?.isVector3) return out.copy(p.chest); if (p.body?.jointAt) return p.at(J.upperChest, out); if (p.isObject3D) return p.getWorldPosition(out); out.copy(p.position); out.y += p.crouching ? 0.75 : p.controls ? 0.9 : 1.25; return out; }
export function headOf(t: Target, out: Vector3): Vector3 { const p = t as any; if (p.head?.isVector3) return out.copy(p.head); if (p.body?.jointAt) { p.at(J.head, out); out.y += 0.08; return out; } if (p.isObject3D) return p.getWorldPosition(out); out.copy(p.position); out.y += p.crouching ? 1.05 : p.controls ? 1.1 : 1.62; return out; }
/** Still a danger or a target: alive, on his feet, not in cuffs, and has not given up; a wound that somebody has patched up changes nothing about that. */
export const standing = (t: Target): boolean => { const p = t as any; return p.alive !== false && p.mode !== 'none' /* a player whom the game has put nowhere yet */ && !p.wounded && !p.cuffed && p.mind?.state !== 'gave up' && p.answer !== 'complies' && p.out !== true; }; // whoever is out only watches
const armed = (t: Target): boolean => { const p = t as any; if (p.mind instanceof Fighter) return p.mind.state !== 'gave up'; return !!(p.carry || p.torch) || !p.body; };

/** Senses shared by everybody who watches out for somebody. */
export abstract class Watcher {
  readonly p: Person; readonly g: Game; readonly people: People; readonly foes: Enemy[];
  protected tick = 0; protected clock = 0;
  constructor(p: Person, g: Game, people: People, foes: readonly Target[]) { this.p = p; this.g = g; this.people = people; this.foes = []; for (const who of foes) this.know(who); this.tick = p.rng.range(0, 0.15); }
  /** Has somebody on the list from now on. */
  know(who: Target): Enemy { let e = this.foes.find((f) => f.who === who); if (!e) this.foes.push((e = { who, notice: 0, seen: false, at: new Vector3(1e9, 0, 0), last: -1e9, first: -1 })); return e; }
  /** He is no enemy any more, or gone for good. */
  forget(who: Target): void { const i = this.foes.findIndex((f) => f.who === who); if (i >= 0) this.foes.splice(i, 1); }
  /** Looks for enemies: view cone, distance, light, and nothing solid in between. */
  protected look(dt: number): void {
    this.clock += dt; if ((this.tick -= dt) > 0) return; const span = 0.12; this.tick = span;
    const p = this.p; p.eye(eye); if (p.body.duck > 0.5) eye.y = Math.max(eye.y, p.position.y + 1.5); // from behind his cover he peeps over it
    for (const f of this.foes) {
      if (!standing(f.who) || (f.who as any).object?.visible === false) { f.seen = false; f.notice = 0; continue; } // a stalker that is not there just now
      headOf(f.who, v); const d = v.distanceTo(eye), off = Math.abs(wrap((Math.atan2(v.x - eye.x, -(v.z - eye.z)) * 180) / Math.PI - p.heading));
      // Behind their back they hear steps, and see their own shadow jump on the wall when a torch is pointed at them.
      const b = f.who as any, steps = d < 4.5 && (b.speed ?? 0) > 0.6 && !b.crouching, beam = b.torch?.on && d < 12 && Math.abs(wrap((Math.atan2(eye.x - v.x, -(eye.z - v.z)) * 180) / Math.PI - (b.heading ?? 0))) < 14;
      let clear = d < 90 && (off < 75 || (off < 105 && d < 9) || d < 1.6 || steps || beam);
      if (clear && !this.g.world.sees(eye, v)) { chestOf(f.who, w); clear = this.g.world.sees(eye, w); }
      if (!clear) { f.seen = false; f.notice = Math.max(0, f.notice - span * 0.25); continue; }
      const lit = this.people.lightAt(v), t = f.who as any, moving = t.speed ?? 0, range = (lit > 3 ? 70 : 4 + lit * 20) * (t.crouching ? 0.6 : 1) * (moving > 3 ? 1.35 : 1) * (t.torch?.on ? 3 : 1) * (off > 45 ? 0.55 : 1);
      if (d > range) { f.seen = false; f.notice = Math.max(0, f.notice - span * 0.2); continue; }
      f.notice = Math.min(1, f.notice + (span / (0.22 + (d / range) * 1.5)) * (this.wary ? 1.8 : 1));
      if (f.notice >= 1) { if (!f.seen && this.clock - f.last > 6) f.first = this.clock; f.seen = true; f.last = this.clock; f.at.copy(t.position ?? v); if (f.first < 0) f.first = this.clock; }
    }
  }
  protected get wary(): boolean { return false; }
  /** The enemy that matters most: seen, near. */
  protected worst(): Enemy | null { let best: Enemy | null = null, s = 1e9; for (const f of this.foes) if (f.seen && standing(f.who)) { const d = f.at.distanceTo(this.p.position); if (d < s) { s = d; best = f; } } return best; }
  /** Is this enemy pointing something at us? True for a player who aims or whose view rests on us. */
  protected threatened(f: Enemy): boolean { const t = f.who as any; if (!armed(f.who)) return false; headOf(f.who, v); const h = t.heading ?? 0, a = Math.abs(wrap((Math.atan2(this.p.position.x - v.x, -(this.p.position.z - v.z)) * 180) / Math.PI - h)), d = v.distanceTo(this.p.position); return a < 5 + 40 / Math.max(1, d) && (t.aiming || t.body?.aim || d < 5); }
  abstract step(dt: number): void;
  end(): void {}
  /** The deck he stands on has moved, and with it the places on it that he has in mind (Person.carried). @internal */
  carried(m: Matrix4): void { const c = (this.g.world as World).carry, on = c?.under(this.p as never); for (const f of this.foes) if (f.at.x < 1e8 && c?.bears(f.who) === on) f.at.applyMatrix4(m); }
}

/** Ways to hold what is surely no gun. A thing of the game's own may be one, and is if it has a muzzle; nothing of the library or of ours is that no gun has the name of, a bag or a suitcase. */
const NO_GUN = /^(cup|flat|torch|mic|radio|camera|club|ball|box)$/;
/** An armed mind: watches, warns, takes cover, fires in bursts, reloads, retreats, gives up. Never sees or shoots through walls. */
export class Fighter extends Watcher {
  state: 'calm' | 'alert' | 'warn' | 'fight' | 'gave up' | 'flees' = 'calm';
  readonly arm: Arm; readonly skill: number; readonly courage: number; protected warns: boolean; protected holds: boolean;
  rounds: number;
  protected stress = 0; protected burst = 0; protected wait = 0; protected reloading = 0; private warned = -99; private aimFor = 0; private settled = 0;
  protected cover: Cover | null = null; private hiding = 0; private peeking = 0; private seekIn = 0; protected hunch: Vector3 | null = null; private hunt = 0; private shots = 0; protected trip: { done: boolean } | null = null;
  /** Where he is running in to before he takes part, and since when. */
  private coming: { to: Vector3; since: number } | null = null;
  constructor(p: Person, g: Game, people: People, o: FightOptions) {
    const x = options('person.fight', o as any, { against: ['any', undefined], weapon: ['string', 'pistol'], skill: ['number', 0.5], courage: ['number', 0.6], warns: 'boolean?', hold: ['boolean', false], from: 'point?' }), list = (x.against === undefined ? [...(g.players ?? [g.player])] : Array.isArray(x.against) ? x.against : [x.against]).flatMap((t: any) => (Array.isArray(t?.members) ? [...t.members, ...(t.members.includes(t.leader) || !t.leader ? [] : [t.leader])] : [t]));
    for (const t of list) if (!t || !(t.isObject3D || t.position)) fail('person.fight', 'an enemy in `against` is missing', 'against: [g.player], or people made before this call.');
    const kid = list.find((t: any) => t.child); if (kid) fail('person.fight', `${kid.name} is a child`, 'children are never attacked in this engine: name an adult.'); gunNamed(x.weapon, 'person.fight');
    const others = list.filter((t: unknown) => t !== p); if (list.length && !others.length) fail('person.fight', `${p.name} cannot fight himself`, 'against: g.player, other people, or a squad.');
    super(p, g, people, others); this.skill = Math.min(1, Math.max(0, x.skill)); this.courage = Math.min(1, Math.max(0, x.courage)); this.arm = armOf(x.weapon); this.rounds = this.arm.rounds; this.warns = x.warns ?? this.courage < 0.85; this.holds = x.hold;
    if (x.from) { const to = p.position.clone(); p.position.copy(g.world.point(x.from)); p.heading = g.world.heading(to, p.position); this.coming = { to, since: 0 }; }
    p.unsteady = 0.05 - 0.036 * this.skill;
    const had = p.body.held.right, items = (g as any).assets?.source?.items, of = had?.object.name ?? ''; if (had && p.gun !== had.object && (NO_GUN.test(had.kind) || (!gunOf(of) && (of in SMALL || items?.[of])))) { if (had.kind === 'torch' && !this.arm.long && !p.holding('left')) { p.hold(null); p.hold(had.object, 'left'); } else p.drop(); } // nobody shoots with a cup
    const { left } = p.body.held; if (!p.holding() && left && p.gun === left.object) { p.hold(null, 'left'); p.hold(left.object); } // he shoots with his right hand
    if (!p.holding()) { if (items?.[x.weapon]) p.hold(x.weapon); else { const t = SMALL.gun(); t.name = x.weapon; t.userData.hold = this.arm.long ? 'long' : 'pistol'; p.hold(t); } }
  }
  protected override get wary(): boolean { return this.state !== 'calm'; }
  get done(): boolean { return this.state === 'gave up' || !this.p.alive; }
  override carried(m: Matrix4): void { super.carried(m); this.cover?.at.applyMatrix4(m); this.cover?.out.applyMatrix4(m); this.hunch?.applyMatrix4(m); this.stand?.applyMatrix4(m); this.coming?.to.applyMatrix4(m); }

  heard(at: Vector3, loud: number, what: string, by?: unknown): void {
    if (this.done || this.coming) return; if (what === 'shot' && this.foes.some((f) => f.who === by)) this.stress += 0.008;
    if (this.state === 'calm' || this.state === 'alert') { this.state = 'alert'; this.hunch = at.clone().add(new Vector3(this.p.rng.bell(1.5), 0, this.p.rng.bell(1.5))); this.hunt = 9 + loud * 6; this.p.glanceAt(at.clone().setY(at.y + 1.2), 2); this.p.ready = 1; if (!this.trip || this.trip.done) this.p.face(this.hunch); }
  }
  /** Is told to drop it, by somebody who stands `near` (0..1). */
  told(near: number): void { if (!this.done) this.stress += (0.12 + 0.16 * near) * (1.25 - this.courage); }
  /** A round of an enemy went by `d` metres away. */
  passed(d: number): void { if (!this.done) this.stress += 0.1 * (1.3 - d) * (1.2 - this.courage) * (this.cover ? 0.5 : 1); }
  hurt(_from: Vector3 | undefined, damage: number): void { const by = _from && this.people.shooterAt(_from, this.p); if (by) this.know(by); this.stress += (damage / 60) * (1.25 - 0.75 * this.courage); if (this.p.alive && !this.done && _from && this.state !== 'fight') { this.state = 'fight'; this.hunch = _from.clone(); this.hunt = 10; this.p.face(_from); } }
  /** A friend went down or gave up near by. */
  shaken(k: number): void { this.stress += k; }

  step(dt: number): void {
    if (this.done || this.p.helpless || this.p.tending) return;
    if (this.coming && !this.arrives(dt)) return;
    this.look(dt); const f = this.worst() ?? this.recent();
    if (!this.steady(dt, f)) return;
    if (f) this.meet(dt, f); else this.search(dt);
  }
  /** Runs to his place first; only somebody right in front of him stops him. */
  private arrives(dt: number): boolean {
    const c = this.coming!, p = this.p; if (!c.since) { p.ready = 0.6; this.trip = p.goTo(c.to, { run: true, near: 0.35 }); } c.since += dt; this.look(dt); const f = this.worst();
    if (!this.trip!.done && c.since < 25 && !(f && f.at.distanceTo(p.position) < 6)) return false; this.coming = null; this.trip = null; return true;
  }
  /** Whom he fought a moment ago and does not see just now, because he is behind his cover. */
  protected recent(): Enemy | null { if (this.state !== 'fight' || !(this.cover || this.holds)) return null; let best: Enemy | null = null; for (const f of this.foes) if (standing(f.who) && this.clock - f.last < 5 && (!best || f.last > best.last)) best = f; return best; }
  /** Fear, empty hands, magazines. False when that is all he can think of. */
  protected steady(dt: number, f: Enemy | null): boolean {
    const p = this.p; this.stress = Math.max(0, this.stress - dt * 0.03);
    if (f && this.threatened(f)) this.stress += dt * (f.at.distanceTo(p.position) < 7 ? 0.17 : 0.03) * (this.state === 'fight' && this.burst > 0 ? 0.2 : 1) * (this.cover ? 0.4 : 1) * (1.15 - this.courage);
    if (!p.holding()) { // disarmed: hands up when somebody is there to see it, otherwise away
      p.aimAt(null); p.ready = 0; p.body.duck = 0; if (f && f.at.distanceTo(p.position) < 14) this.giveUp(); else if (p.busy !== 'walk' && this.foes.length) { this.state = 'flees'; p.strafing = null; p.flee(this.foes[0].who, { until: 40 }); } return false;
    }
    if (this.breaks(f)) return false;
    if (this.reloading > 0) { this.reloading -= dt; if (this.reloading <= 0) this.rounds = this.arm.rounds; }
    this.wait -= dt; return true;
  }
  /** An enemy in sight: a warning, then the fight. */
  protected meet(dt: number, f: Enemy): void {
    const p = this.p, t = this.clock;
    if (this.state !== 'fight') {
      if (this.state !== 'warn') { p.stop(); p.ready = 1; p.aimAt(f.who); this.state = 'warn'; p.mood = 'angry';
        if (t - this.warned < 9) this.aimFor = Math.max(this.aimFor, t - this.warned + 0.4); // has said so already
        else { this.warned = t; this.aimFor = this.warns && f.at.distanceTo(p.position) > 2.5 ? p.rng.range(1.3, 2.4) : 0.75 - 0.35 * this.skill; if (this.warns) this.warn(); }
      }
      // Being shot at, or time up, ends the talking.
      if (t - this.warned > this.aimFor) { this.state = 'fight'; p.mood = 'angry'; this.settled = 0; this.wait = p.rng.range(0.1, 0.35); this.people.alarm(p, f.who); }
      return;
    }
    this.engage(dt, f);
  }

  protected engage(dt: number, f: Enemy): void {
    const p = this.p, d = f.at.distanceTo(p.position), a = this.arm; this.settled += dt; this.hunt = 14; p.mood = 'angry'; // so long he will look for him once he is out of sight
    p.aimAt(f.who);
    if (this.rounds <= 0 && this.reloading <= 0) { this.reloading = a.reload * (1.25 - 0.35 * this.skill); this.burst = 0; p.act('reload', { seconds: this.reloading }); this.tells('reload'); this.hiding = Math.max(this.hiding, this.reloading); }
    // --- cover: look for it when the shooting starts, hide between bursts
    if (this.holds) { if (this.atPost(f, dt)) return; } else {
      if ((this.seekIn -= dt) <= 0 && !this.cover) { this.seekIn = 2.5; this.cover = this.findCover(f); if (this.cover && this.cover.at.distanceTo(p.position) > 0.6) this.trip = p.goTo(this.cover.at, { run: true, near: 0.35 }); }
      if (this.cover) {
        const c = this.cover, there = !this.trip || this.trip.done;
        if (!this.g.world.sees(v.copy(c.out).setY(c.out.y + 1.4), w.copy(f.at).setY(f.at.y + 1.1)) && this.clock - f.last > 3) { this.cover = null; p.body.duck = 0; }
        if (there) { this.hiding -= dt; this.peeking -= dt; p.body.duck = c.low && this.hiding > 0 ? 1 : 0; if (this.hiding > 0) { this.lean(c.at, dt); if (c.low) p.aimAt(null); return; } if (this.peeking <= 0 && this.burst <= 0) { if (this.peeking < -0.8 - 2.6 * this.courage) { this.hiding = p.rng.range(0.7, 2) * (1.45 - this.courage); this.peeking = 0; } } this.lean(c.out, dt); }
        else if (d > 5) return; // runs for it without shooting
      } else if (d < a.near && !this.trip) this.shuffle(f, dt, -1); else if (d > a.far) this.shuffle(f, dt, 1); else this.shuffle(f, dt, 0);
    }
    if (this.reloading > 0 || this.still) return;
    if (this.burst > 0) { if (this.wait <= 0) { this.wait = a.every * p.rng.range(0.9, 1.35); this.burst--; this.shoot(f); if (this.burst === 0) this.wait = p.rng.range(...a.pause) * (1.35 - 0.6 * this.skill); } return; }
    if (this.wait <= 0 && d < a.far * 1.6) { 
      if (this.clearShot(f)) this.burst = p.rng.int(...a.burst); else { this.wait = 0.25; this.blind += 0.25; }
      if (this.blind > this.bears && !this.holds) { this.burst = 0; this.blind = 0; this.cover = null; p.body.duck = 0; this.seekIn = 3; p.strafing = null; this.flank(f, d); }
    }
  }
  private warn(): void {
    const p = this.p; if (/^(police|guard)/.test(p.id)) p.shout(p.rng.pick(['Drop the gun!', "Police! Don't move!", 'Show me your hands!']), { loud: true, mood: 'angry' });
    else p.shout(p.rng.pick(['Stay back!', 'Get out of here!', "Don't come any closer!", 'Drop it!']), { loud: true, mood: 'angry' });
  }
  /** Takes cover and aims, but may not shoot. */
  protected get still(): boolean { return false; }
  /** Told when he does something others should know. */
  protected tells(_what: 'reload'): void {}
  /** Has had no clear line for a while: goes and gets one. */
  protected flank(f: Enemy, d: number): void { this.trip = this.p.goTo(this.about(f.at, 2), { speed: 1.5, near: Math.max(3, d * 0.6) }); }
  /** Somewhere near a point, but nowhere inside a wall: a way that begins there ends at once, one that leads there would be searched for all over the town. */
  private about(at: Vector3, far: number): Vector3 { const r = this.p.rng, q = new Vector3(at.x + r.bell(far), at.y, at.z + r.bell(far)); return this.g.world.path(q, this.p.position).length ? q : at.clone(); }
  /** Seconds in which he could not shoot, for walls or people in the line. */
  protected blind = 0;
  /** How long he puts up with it before he looks for another line. */
  protected get bears(): number { return 2.2; }
  private side = 0; private sideFor = 0;
  private down = false; private hid = false; private turnIn = 0; private stand: Vector3 | null = null;
  /** At a post: up to look and shoot, down to wait or reload, each for a while, and now and then a step to one side. True while nothing of him shows. */
  protected atPost(f: Enemy, dt: number): boolean {
    const p = this.p, r = p.rng, W = this.g.world; this.stand ??= p.position.clone(); p.strafing = f.at; // eyes on the enemy whatever the feet do
    if ((this.turnIn -= dt) <= 0) {
      this.down = !this.down; if (!this.down) this.turnIn = r.range(1.5, 3.4) * (0.6 + 0.6 * this.courage);
      else { this.turnIn = r.range(0.9, 2.3) * (1.5 - 0.7 * this.courage); this.hid = !W.sees(headOf(f.who, v), w.set(p.position.x, p.position.y + 0.75, p.position.z)); if (r.chance(0.5)) this.sidle(f); }
    }
    const low = this.down || this.reloading > 0; p.body.duck = low ? 1 : 0; if (!low || !this.hid) return false; p.aimAt(null); return true;
  }
  /** Another spot within a step of the post from which the enemy can be seen as well. */
  private sidle(f: Enemy): void {
    const p = this.p, W = this.g.world, s = this.stand!, dx = f.at.x - s.x, dz = f.at.z - s.z, l = Math.hypot(dx, dz) || 1, k = p.rng.range(0.45, 1) * (p.rng.chance(0.5) ? 1 : -1), x = s.x - (dz / l) * k, z = s.z + (dx / l) * k, g = W.ground(x, z, s.y + 0.6);
    if (g.none || Math.abs(g.y - s.y) > 0.25 || !W.sees(from.set(s.x, s.y + 0.6, s.z), v.set(x + (x - s.x) * 0.3 / Math.abs(k), s.y + 0.6, z + (z - s.z) * 0.3 / Math.abs(k))) || !W.sees(from.set(x, g.y + 1.5, z), headOf(f.who, v))) return;
    const q = new Vector3(x, g.y, z); if (W.path(q, p.position).length) p.goTo(q, { speed: 0.9, near: 0.12 });
  }
  /** Moves while fighting: closer, away, or a few steps to the side, never turning the back. */
  private shuffle(f: Enemy, dt: number, way: number): void {
    const p = this.p; if ((this.sideFor -= dt) <= 0) { this.sideFor = p.rng.range(0.8, 2.6); this.side = p.rng.chance(0.4) ? 0 : p.rng.chance(0.5) ? 1 : -1; }
    if (this.trip && !this.trip.done) return; if (!way && !this.side) { p.strafing = null; return; } const dx = f.at.x - p.position.x, dz = f.at.z - p.position.z, l = Math.hypot(dx, dz) || 1, x = (dx / l) * way + (-dz / l) * this.side * 0.8, z = (dz / l) * way + (dx / l) * this.side * 0.8;
    if (Math.abs(x) + Math.abs(z) < 0.01) return; from.set(p.position.x, p.position.y + 0.7, p.position.z); if (this.g.world.ray(from, v.set(x, 0, z), 0.9, { people: false })) { this.side = -this.side; return; }
    p.strafing = f.at; p.velocity.x += (x * 1.25 - p.velocity.x) * Math.min(1, dt * 5); p.velocity.z += (z * 1.25 - p.velocity.z) * Math.min(1, dt * 5);
  }
  protected lean(to: Vector3, dt: number): void { const p = this.p, dx = to.x - p.position.x, dz = to.z - p.position.z, d = Math.hypot(dx, dz); if (d < 0.12) { return; } if (this.foes.length) p.strafing = this.foes[0].at; const s = Math.min(1.5, d * 4); p.velocity.x += ((dx / d) * s - p.velocity.x) * Math.min(1, dt * 8); p.velocity.z += ((dz / d) * s - p.velocity.z) * Math.min(1, dt * 8); }

  /** A place near by where the enemy cannot see one, from which one step shows him again. A few rays a step are enough. */
  protected findCover(f: Enemy, rings: readonly number[] = [1.6, 3.4, 5.6], worth: ((at: Vector3) => number) | null = null): Cover | null {
    const p = this.p, W = this.g.world, threat = headOf(f.who, new Vector3()); let best: Cover | null = null, score = 1e9;
    for (const r of rings) for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283 + r, x = p.position.x + Math.sin(a) * r, z = p.position.z + Math.cos(a) * r, gr = W.ground(x, z, p.position.y + 1); if (gr.none || Math.abs(gr.y - p.position.y) > 0.8) continue;
      const chest = new Vector3(x, gr.y + 1.35, z), knee = new Vector3(x, gr.y + 0.7, z), high = !W.sees(threat, chest), low = !W.sees(threat, knee); if (!low) continue;
      const dx = threat.x - x, dz = threat.z - z, l = Math.hypot(dx, dz) || 1; let out: Vector3 | null = null;
      if (!high) out = new Vector3(x, gr.y, z); else for (const s of [1, -1]) { const o = new Vector3(x + (-dz / l) * s * 0.75, gr.y, z + (dx / l) * s * 0.75); if (W.sees(threat, new Vector3(o.x, o.y + 1.4, o.z)) && W.sees(chest, new Vector3(o.x, o.y + 1.35, o.z))) { out = o; break; } }
      if (!out) continue; const s = r + (worth ? worth(chest) : 0) + (l < 3 ? 6 : 0) + p.rng.range(0, 1.2) + (this.people.all.some((q) => q !== p && q.alive && Math.hypot(q.position.x - x, q.position.z - z) < 1) ? 9 : 0);
      if (s < score) { score = s; best = { at: new Vector3(x, gr.y, z), out, low: !high }; }
    }
    // The way is looked for backwards: from a place inside a crate one gets nowhere at once, towards it one would search the whole town.
    if (best) { let l = 0, a = best.at; for (const b of W.path(best.at, p.position)) { l += a.distanceTo(b); a = b; } if (a.distanceTo(p.position) > 0.8 || l > p.position.distanceTo(best.at) * 1.7 + 1.5) return null; } // or behind a wall that is far to walk round
    return best;
  }
  /** Metres behind the enemy in which nobody uninvolved may stand either. */
  protected care = 0;
  protected muzzle(out: Vector3): Vector3 { const o = this.p.holding(), m = o?.getObjectByName('muzzle'); if (m) return m.getWorldPosition(out); this.p.at(J.rightHand, out); return out; }
  protected clearShot(f: Enemy): boolean { chestOf(f.who, aim); if (!(f.who as any).body) aim.y -= 0.12; this.muzzle(from); const p = this.p; if (!this.g.world.sees(from, aim)) return false; v.subVectors(aim, from); const d = v.length(), h = this.g.world.ray(from, v, d, { ignore: [p, p.object, f.who, (f.who as any).figure ?? (f.who as any).person] }); return (!h?.person || this.people.hostile(p, h.person)) && !this.people.inLine(p, from, v.divideScalar(d), d, this.foes); }
  private shoot(f: Enemy): void {
    const p = this.p; if (!this.clearShot(f)) { this.burst = 0; this.wait = 0.3; return; }
    this.rounds--; this.shots++; const t = f.who as any, fresh = Math.exp(-this.settled / (1.4 - 0.7 * this.skill)), d = from.distanceTo(aim), s = this.arm.spread + (0.052 - 0.043 * this.skill) * (1 + 1.6 * fresh) * (1 + Math.min(1, (t.speed ?? 0) / 4)) * (p.speed > 0.5 ? 1.5 : 1) * (p.mood === 'hurt' ? 1.5 : 1);
    v.subVectors(p.body.aim ? p.aimPoint(w) : aim, from).normalize(); w.subVectors(aim, from).normalize(); v.lerp(w, 0.5).normalize(); v.x += p.rng.bell(s); v.y += p.rng.bell(s * 0.55) - s * 0.25; // low rather than high, as frightened people shoot
    v.z += p.rng.bell(s); v.normalize(); if (this.people.inLine(p, from, v, d, this.foes, this.care)) { this.rounds++; this.burst = 0; this.wait = 0.3; this.blind += 0.4; return; } // never along a line with a friend in it
    this.blind = 0; p.body.kick(this.arm.long ? 0.5 : 0.8); this.g.weapons.fire(this.arm.id, from.clone(), v.clone(), p); this.people.noise(from, 1, 'shot', p); this.people.passing(from, v, p);
  }

  /** Nobody in sight: goes to where he last saw or heard somebody, carefully, then calms down. */
  protected search(dt: number): void {
    if (!this.foes.length) { this.state = 'calm'; this.p.aimAt(null); this.p.ready = 0; return; } // nobody left on the list
    const p = this.p, last = this.foes.reduce((a, b) => (b.last > a.last ? b : a)); this.burst = 0; p.strafing = null; p.body.duck = 0;
    if (this.state === 'warn') { this.state = 'alert'; this.hunt = 12; }
    if (this.state === 'fight' || this.state === 'alert') {
      if (this.clock - last.last < 1.6) { p.aimAt(v.copy(last.at).setY(last.at.y + 1.2).clone()); return; } // keeps the corner covered
      p.aimAt(null); p.ready = 1; this.hunt -= dt; this.cover = null;
      if (this.reloading <= 0 && this.rounds < this.arm.rounds * 0.4) { this.reloading = this.arm.reload; p.act('reload', { seconds: this.reloading }); }
      if (this.hunt <= 0) { this.state = 'calm'; p.ready = 0.4; p.mood = 'calm' === p.mood ? 'calm' : 'tired'; this.trip = null; return; }
      if (!this.holds && (!this.trip || this.trip.done) && this.courage > 0.25 && this.reloading <= 0) { const at = last.last > -1e8 && this.clock - last.last < 30 ? last.at : this.hunch; if (at && at.distanceTo(p.position) > 2.2) { this.trip = p.goTo(this.about(at, 1), { speed: 1.05, near: 1.4 }); p.gait('tactical'); } else if (p.rng.chance(dt * 0.5)) p.face(p.rng.range(0, 360)); }
    }
  }
  /** Fear against courage: gives up, runs, or freezes. */
  protected breaks(f: Enemy | null): boolean {
    const p = this.p, limit = 0.35 + this.courage * 1.6 - (p.health < 45 ? 0.35 : 0); if (this.stress < limit) return false;
    if (this.courage > 0.82 && p.health > 40) { this.stress = limit * 0.6; this.cover = null; this.seekIn = 0; return false; }
    const near = f ? f.at.distanceTo(p.position) : 99, faced = !!f && (near < 11 || this.threatened(f));
    if (!faced && f && near > 11 && this.courage > 0.15 && p.rng.chance(0.6)) { this.stress = limit * 0.5; this.cover = null; p.aimAt(null); p.flee(f.who, { until: 30 }); this.state = 'alert'; this.hunt = 6; this.foes.forEach((x) => { x.notice = 0; x.seen = false; }); return true; }
    this.giveUp(); return true;
  }
  giveUp(): void {
    const p = this.p; if (this.state === 'gave up') return; this.state = 'gave up'; p.aimAt(null); p.ready = 0; p.strafing = null; p.body.duck = 0; p.gait(null); p.stop(); p.drop('right'); p.act(p.rng.chance(0.5) ? 'surrender' : 'surrender_kneel');
    p.shout(p.rng.pick(['Okay! Okay!', "Don't shoot!", 'All right, I give up!', "I'm putting it down!"]), { loud: true }); p.mood = 'calm'; this.g.log(`${p.name} gives up`); for (const q of this.people.all) if (q !== p && q.mind instanceof Fighter && q.position.distanceTo(p.position) < 14 && !(this.foes.some((x) => x.who === q))) q.mind.shaken(0.15);
  }
}

/** Somebody without a weapon: startles, backs away, runs if there is a way, puts the hands up when there is none. */
export class Afraid extends Watcher {
  state: 'calm' | 'startled' | 'flees' | 'gave up' = 'calm'; readonly courage: number; private since = 0; private near = 0;
  constructor(p: Person, g: Game, people: People, o: FearOptions) { const x = options('person.fear', o as any, { of: 'any', courage: ['number', 0.35] }), list = Array.isArray(x.of) ? x.of : [x.of]; for (const t of list) if (!t || !(t.isObject3D || t.position)) fail('person.fear', 'there is nobody to be afraid of', 'person.fear({ of: g.player }).'); if (list.every((t: unknown) => t === p)) fail('person.fear', `${p.name} cannot be afraid of himself`, 'person.fear({ of: g.player }).'); super(p, g, people, list.filter((t: unknown) => t !== p)); this.courage = x.courage; }
  heard(at: Vector3, loud: number, what: string): void { const p = this.p; if (this.state === 'gave up') return; if (what === 'shot') { p.mood = 'scared'; p.glanceAt(at.clone(), 1); if (this.state === 'calm') { this.state = 'startled'; this.since = 0; p.body.knock(-0.12, 0, 0, -0.1, 0, 0); if (at.distanceTo(p.position) < 25) p.act('cower'); } } else if (loud > 0.4) p.glanceAt(at.clone().setY(at.y + 1.3), 1.5); }
  hurt(): void { this.p.mood = 'hurt'; }
  step(dt: number): void {
    const p = this.p; this.look(dt); const f = this.worst(); this.since += dt; if (this.state === 'gave up') return;
    if (!f) { this.near = 0; if (this.state === 'startled' && this.since > 7) { this.state = 'calm'; p.stop(); } return; }
    const d = f.at.distanceTo(p.position); p.lookAt(f.who);
    if (this.state === 'calm') { this.state = 'startled'; this.since = 0; p.stop(); p.mood = 'scared'; p.body.knock(-0.16, 0, 0, -0.12, 0, 0); p.body.face.wink(); p.face(f.at); return; }
    if (this.state === 'startled') {
      if (d < 7 || this.threatened(f)) this.near += dt; else this.near = Math.max(0, this.near - dt);
      if (this.near > 0.8 + this.courage) { this.state = 'gave up'; p.stop(); const beast = /creature/.test((f.who as { id?: string }).id ?? ''), hands = !p.child && p.rng.chance(0.7), words = p.rng.pick(["Please, don't!", "Don't shoot, please!", "I didn't do anything!", 'Okay, okay!']); p.act(hands && !beast ? 'surrender' : 'cower'); p.shout(beast ? "Please, don't!" : words, { loud: true }); if (!beast) p.mood = 'calm'; /* before a monster nobody puts his hands up */ this.g.log(`${p.name} gives up`); return; }
      if (this.since > 0.9 && d > 7 && p.busy !== 'walk') p.flee(f.who, { until: 28 });
      else if (d < 5 && this.since < 3) { p.strafing = f.at; const l = Math.max(0.5, d), back = 0.8; from.set(p.position.x, p.position.y + 0.8, p.position.z); v.set((p.position.x - f.at.x) / l, 0, (p.position.z - f.at.z) / l); if (v.lengthSq() > 0.01 && !this.g.world.ray(from, v, 0.7, { people: false })) { p.velocity.x += (v.x * back - p.velocity.x) * Math.min(1, dt * 5); p.velocity.z += (v.z * back - p.velocity.z) * Math.min(1, dt * 5); } }
    }
  }
}

