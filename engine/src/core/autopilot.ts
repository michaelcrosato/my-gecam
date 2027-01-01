import { type Object3D, Vector3 } from 'three/webgpu';
import type { Game, Pad, Person, Place, Route, Target, Vehicle } from '../contract.ts';
import type { VirtualSource } from '../input/input.ts';
import { watched } from '../input/sets.ts';
import type { Gangway } from '../people/aboard.ts';
import type { World } from '../world/index.ts';
import { choose, fail } from './errors.ts';

const RAD = Math.PI / 180;
/** What it has to know of a boat. */
interface Afloat { readonly gone: boolean; readonly object: Object3D; readonly helm: Vector3; holds(p: Vector3): boolean; pilots(to: Vector3, o: { knots?: number; near?: number }, dt: number): { there: boolean; controls: { steer: number; throttle: number; brake: number } } }
const isBoat = (v: unknown): v is Afloat => !!v && typeof (v as { pilots?: unknown }).pilots === 'function';
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** The bot's hands: presses the same actions a player would, with a person's pace and small mistakes. */
export class Bot implements Pad {
  /** How to land an aircraft: put here by the aircraft themselves, so that games without them do not carry it. */
  static pilot: ((g: Game, pad: Pad, plane: Vehicle, route: Route, like?: 'beginner') => boolean) | null = null;
  /** How to take off, cross mountains and get to a place: from the aircraft as well. */
  /** Where one steps over a rail, from a quay onto a deck or back: put here by whatever has boats. */
  static gangway: ((g: Game, who: never, goal: Vector3, way: readonly Vector3[]) => Gangway | null) | null = null;
  static flyer: ((g: Game, pad: Pad, plane: Vehicle, to: Place, o: { height?: number; kmh?: number }) => boolean) | null = null;
  private g: Game;
  private v: VirtualSource;
  private route: { to: Vector3; way: Vector3[]; at: number } | null = null;
  private stuck = 0;
  private knocked = -9;
  private was = new Vector3();
  constructor(g: Game) { this.g = g; this.v = g.input.bot; }

  /** Before every turn of the autopilot: whatever it does not set again is let go, as with a thumb that leaves the stick. */
  fresh(): void {
    this.v.release();
    for (const [what, t] of this.tasks) if (t.seen < this.turn) this.tasks.delete(what);
    this.turn++;
    const at = this.self()?.position; if (at && at.distanceTo(this.rest.at) > 1.2) this.rest = { at: at.clone(), since: this.g.time };
  }
  private turn = 0;
  /** What it is at, and since when: for the report when a run does not end. */
  private tasks = new Map<string, { says: string; since: number; seen: number; goal: Vector3 | null }>();
  private rest = { at: new Vector3(1e9, 0, 0), since: 0 };
  /** Seconds since he last got a metre further. */
  get stands(): number { return this.g.time - this.rest.since; }
  /** The one he plays, once the game has put him somewhere. */
  private self(): Game['player'] | null { const p = (this.g as any).made?.get('player'); return p && p.mode !== 'none' ? p : null; }
  /** `what`: said as it was when it began, for a boat is somewhere else in every step, and it is one task all the same. `who`: what it is about, if that has no fixed place. */
  private task(what: string, goal: Vector3 | null = null, who: unknown = null): void { const o = who as { uuid?: string; object?: { uuid?: string } } | null, id = o?.uuid ?? o?.object?.uuid, key = id ? `${what.split(' ')[0]} ${id}` : what, t = this.tasks.get(key); if (t) { t.seen = this.turn; t.goal = goal; } else this.tasks.set(key, { says: what, since: this.g.time, seen: this.turn, goal }); }
  private name(t: unknown, p: Vector3): string { const n = (t as any)?.name || (t as any)?.object?.name; return `${typeof n === 'string' && n ? `${n} at ` : ''}[${p.x.toFixed(1)}, ${p.z.toFixed(1)}]`; }
  report(): string[] {
    const g = this.g, p = this.self(), out: string[] = [], f = (v: number) => v.toFixed(1), now = g.time, long = (t: number) => `${Math.round(now - t)} s`;
    if (p) {
      const car = p.vehicle, hand = (p as any).atHand as string | null;
      out.push(car ? `${(car as any).name || 'the vehicle'} at [${f(car.position.x)}, ${f(car.position.y)}, ${f(car.position.z)}], ${Math.round((car as any).kmh ?? 0)} km/h, within a metre for ${long(this.rest.since)}` : `the player at [${f(p.position.x)}, ${f(p.position.y)}, ${f(p.position.z)}], heading ${Math.round(wrap(p.heading))}, within a metre for ${long(this.rest.since)}${p.alive ? '' : ', dead'}${hand ? `, offered "${hand}"` : ''}`);
    }
    for (const t of this.tasks.values()) {
      const what = t.says; let more = '';
      const way = t.goal && this.route && this.route.to.distanceTo(t.goal) <= 1 ? this.route.way : null; // the one he goes: to look for another would change what is found after that, and whoever is watched would go another way than whoever is not
      if (what.startsWith('walkTo') && t.goal && p && way) { const end = way[way.length - 1] ?? p.position, short = Math.hypot(end.x - t.goal.x, end.z - t.goal.z); more = way.length && short < 1 ? `, ${f(p.position.distanceTo(t.goal))} m to go${now - this.rest.since > 2 ? this.blocked(p.position, way, t.goal) : ''}` : `, but there is no way there on foot: the path ends ${f(short)} m short at [${f(end.x)}, ${f(end.z)}]${this.barred(end)}`; }
      out.push(`autopilot: ${what} for ${long(t.since)}${more}`);
    }
    if (!this.tasks.size && !watched((this.g as any).spec?.controls)) out.push('autopilot: it does nothing by itself now, no walkTo, lookAt, shoot, drive or flyTo (right while it hides or a scene plays)');
    const last = (g as any).journal?.at(-1) as [number, string] | undefined; if (last) out.push(`last in the log: ${last[0].toFixed(1)} s ${last[1]}`);
    return out;
  }
  /** The door that bars a way ending there, if one does. */
  private barred(end: Vector3): string {
    const doors = ((this.g as any).made?.get('place')?.standing ?? []).flatMap((b: any) => b.doors ?? []) as { position: Vector3; locked: boolean; strength: number }[];
    const d = doors.filter((x) => x.locked && Math.abs(x.position.y - end.y) < 1.5).map((x) => ({ x, far: Math.hypot(x.position.x - end.x, x.position.z - end.z) })).sort((a, b) => a.far - b.far)[0];
    return d && d.far < 2 ? `, in front of a locked door${d.x.strength > 0 ? ' that can be kicked in' : " nobody can force (strength: 'never')"}; open it with door.locked = false` : '';
  }
  /** What his body runs into on a way that is free for the path finder. */
  private blocked(at: Vector3, way: readonly Vector3[], goal: Vector3): string {
    const to = way.find((w) => Math.hypot(w.x - at.x, w.z - at.z) > 0.4) ?? goal, dir = new Vector3(to.x - at.x, 0, to.z - at.z); if (dir.length() < 0.05) return ''; dir.normalize();
    let near: any = null; const from = new Vector3();
    for (const up of [0.3, 0.9, 1.5]) for (const side of [-0.24, 0, 0.24]) { const h = this.g.world.ray(from.set(at.x - dir.z * side, at.y + up, at.z + dir.x * side), dir, 1, { ignore: [this.g.player, this.g.player.person, this.g.player.person?.object, this.g.player.vehicle].filter(Boolean) }) as any; if (h && (!near || h.distance < near.distance)) near = h; }
    if (!near) return ', and nothing stands in his way'; let o = near.object, name = near.person?.name ?? near.vehicle?.id ?? ''; for (; o && !name; o = o.parent) if (o.name && !/^solid|^rays/.test(o.name)) name = o.name;
    return `; ${name || 'something'} of ${near.surface ?? 'unknown stuff'} stands ${near.distance.toFixed(1)} m in front of him at [${near.point.x.toFixed(1)}, ${near.point.y.toFixed(1)}, ${near.point.z.toFixed(1)}]`;
  }
  set(action: string, value: number | boolean): void { this.v.set(action, value); }
  press(action: string, seconds = 0): void { this.v.press(action, seconds); }
  vector(action: string, x: number, y: number): void { this.v.vector(action, x, y); }
  look(x: number | string, y: number, z = 0): void { if (typeof x === 'string') this.v.look(x, y, z); else this.v.look('look', (-x * 120 * RAD) / 60, (y * 120 * RAD) / 60); }
  clear(): void { this.v.clear(); this.route = null; }

  private where(t: Place | Target): Vector3 {
    if (t instanceof Vector3) return t.clone();
    if (Array.isArray(t)) return this.g.world.point(t);
    const p = (t as any)?.position;
    if (!p) fail('autopilot', 'the target is not a place or a thing', 'pass [x, z], a Vector3, a person, a vehicle or an object.');
    return (t as any).isObject3D ? (t as any).getWorldPosition(new Vector3()) : p.clone();
  }

  /** What the player sees with: the lens he carries, or his own eyes while somebody else films. His shots start there too (see weapons.ts). */
  private get eyes(): Vector3 { const { cam, player } = this.g; return player.head.distanceToSquared(cam.position) < 1 ? cam.position : player.head; }
  lookAt(what: Place | Target, o: { speed?: number } = {}): boolean {
    const p = this.g.player, to = this.where(what); this.task(`lookAt ${this.name(what, to)}`, null, what); if ((p as any).filmed && !(this.g.input as any).has('fire')) return true; // seen from outside he turns to things by himself; with a gun he aims
    if (typeof (what as any)?.joint === 'function') (what as Person).joint('chest').getWorldPosition(to); else if ((what as any)?.object) to.y += 1.3; // people wherever their chest is, also on the ground
    // What is closer than an arm is looked at from the middle of the body: the lens in front of it would swing past it for ever.
    const lens = this.eyes, near = Math.hypot(to.x - lens.x, to.z - lens.z) < 0.7, eye = near ? new Vector3(p.position.x, lens.y, p.position.z) : lens, flat = Math.hypot(to.x - eye.x, to.z - eye.z), on = Math.max(3, Math.min(20, Math.atan2(0.12, flat) / RAD));
    const yaw = flat < 0.12 ? 0 : wrap((Math.atan2(to.x - eye.x, -(to.z - eye.z)) / RAD) - p.heading), pitch = Math.max(-80, Math.min(80, Math.atan2(to.y - eye.y, flat) / RAD)) - p.pitch;
    const max = (o.speed ?? 150) / 60, ease = (d: number) => Math.sign(d) * Math.min(max, Math.abs(d) * 0.14 + 0.05);
    if (Math.abs(yaw) > 0.4 || Math.abs(pitch) > 0.4) this.v.look('look', -ease(yaw) * RAD, ease(pitch) * RAD);
    return Math.abs(yaw) < on && Math.abs(pitch) < on;
  }

  shoot(who: Person): boolean {
    this.task(`shoot ${this.name(who, who.position)}`);
    const g = this.g, eye = this.eyes, me = g.player.person, chest = who.joint('chest').getWorldPosition(new Vector3()), mine = [g.player, me, me?.object];
    const free = who.alive && g.world.sees(eye, chest, [who, who.object, ...mine]);
    if (this.mark !== who) { this.mark = who; this.steady = 0; }
    this.v.set('aim', free);
    if (!free) { this.steady = 0; return false; }
    this.steady = this.lookAt(who) && g.weapons.inSight === who ? this.steady + 1 / 60 : Math.max(0, this.steady - 1 / 30);
    // Whoever stands in front of or behind them could catch a bullet that misses or goes through: step aside first.
    const dir = chest.clone().sub(eye).normalize(), far = eye.distanceTo(chest);
    const risk = g.people.all.find((p) => {
      if (p === who || p === me || !p.alive || p.mood === 'angry') return false;
      const c = p.joint('chest').getWorldPosition(new Vector3()), off = c.clone().sub(eye), along = off.dot(dir);
      return along > 0.4 && along < far + 14 && off.addScaledVector(dir, -along).length() < 0.35 + along * 0.05 && g.world.sees(eye, c, [who, who.object, p, p.object, ...mine]);
    });
    if (risk) { if (g.time > this.aside.until) this.aside = { until: g.time + 0.9, way: this.aside.way * (g.time - this.aside.until < 0.2 ? -1 : 1) }; this.v.vector('move', this.aside.way * 0.7, 0); this.steady = 0; return true; }
    this.v.vector('move', 0, 0);
    const gun = g.weapons.current;
    if (gun && gun.rounds === 0) { if (g.time - this.fired > 0.6) { this.fired = g.time; this.v.press('reload'); } return true; }
    if (this.steady > 0.3 && g.time - this.fired > 0.33) { this.fired = g.time; this.v.press('fire'); }
    return true;
  }
  private mark: Person | null = null;
  private steady = 0;
  private fired = -9;
  private aside = { until: -9, way: 1 };

  walkTo(to: Place | Target, o: { run?: boolean; near?: number } = {}): boolean {
    const p = this.g.player, goal = this.where(to), near = o.near ?? 0.9, d = Math.hypot(goal.x - p.position.x, goal.z - p.position.z);
    this.task(`walkTo ${this.name(to, goal)}`, goal, to); const sea = this.atSea(goal, near); if (sea !== null) return sea;
    // Near means near on foot and in view: three metres away behind a wall or a closed door is not there yet.
    if (d < near && Math.abs(goal.y - p.position.y) < 1.6 && (d < 0.8 || (this.onFoot(goal) < near * 1.6 + 0.8 && this.inView(goal, to)))) { this.v.vector('move', 0, 0); this.v.set('run' in (this.g.input as any).actionNames?.() ? 'run' : this.runName(), false); this.route = null; return true; }
    if (!this.route || this.route.to.distanceTo(goal) > 1 || this.g.time - this.route.at > (this.route.way.length ? 2.5 : 0.8)) this.route = { to: goal, way: this.g.world.path(p.position, goal), at: this.g.time };
    const way = this.route.way;
    while (way.length > 1 && Math.hypot(way[0].x - p.position.x, way[0].z - p.position.z) < 0.55) way.shift();
    const next = way[0] ?? goal, want = Math.atan2(next.x - p.position.x, -(next.z - p.position.z)) / RAD, off = wrap(want - p.heading);
    const filmed = (p as any).filmed as boolean, way2 = filmed ? wrap(want - (p as any).view) : off;
    if (!filmed) this.v.look('look', -Math.sign(off) * Math.min(3.2, Math.abs(off) * 0.12) * RAD, -(p.pitch + 3) * 0.05 * RAD);
    // Walk where the path leads even while still turning, as people do. Filmed from outside, the stick points there in the picture.
    this.v.vector('move', Math.sin(way2 * RAD) * 0.95, Math.cos(way2 * RAD) * 0.95);
    this.v.set(this.runName(), !!o.run && Math.abs(off) < 40);
    // Doors in the way are opened, locked ones kicked in, as the prompt offers it.
    const hand = (p as any).atHand as string | null;
    if (hand && /door|^kick it/i.test(hand) && !/^close/i.test(hand) && this.g.time - this.knocked > 0.9) { this.knocked = this.g.time; this.v.press('interact'); }
    // Caught on something: sidestep, and look for another way.
    this.stuck = p.position.distanceTo(this.was) < 0.004 ? this.stuck + 1 / 60 : 0;
    this.was.copy(p.position);
    if (this.stuck > 0.5) {
      // Still here since the last time: back off a little further, to the other side, before trying the same way again.
      const again = p.position.distanceTo(this.trap.at) < 1.5 && this.g.time - this.trap.when < 12;
      this.trap = { at: p.position.clone(), when: this.g.time, times: again ? this.trap.times + 1 : 1, way: -this.trap.way, until: this.g.time + 0.35 + 0.35 * Math.min(6, again ? this.trap.times : 0) };
      this.route = null; this.stuck = 0;
    }
    if (this.g.time < this.trap.until) this.v.vector('move', this.trap.way * 0.9, this.trap.times > 1 ? -0.7 : -0.2);
    return false;
  }
  /** Over a rail, if that lies between: out of the water onto whatever is there, from a quay onto a deck, from there ashore. False: it is busy with that, or swims there. True: what it was to go to is in the water, and it is beside it. Null: no water lies between. */
  private bridge: { to: Vector3; at: number; q: Gangway | null } = { to: new Vector3(1e9, 0, 0), at: -9, q: null };
  private atSea(goal: Vector3, near: number): boolean | null {
    const g = this.g as Game & { seas?: Iterable<{ swims(who: unknown): boolean; wet(p: Vector3): boolean }>; made?: Map<string, { boats?: readonly Afloat[] }> }, p = g.player as Game['player'] & { crossing?: unknown; atHand: string | null }, seas = g.seas ? [...g.seas] : []; if (!seas.length) return null; if (p.crossing) { this.v.vector('move', 0, 0); this.route = null; return false; }
    const hand = p.atHand ?? '', swims = seas.some((s) => s.swims(p)), over = (): boolean => { this.v.vector('move', 0, 0); this.tap(); return false; }, boats = g.made?.get('vehicles')?.boats ?? [], on = (x: Vector3): Afloat | undefined => boats.find((b) => !b.gone && b.holds(x));
    if (swims) { this.route = null; /* nobody asks for a way on foot any more, or `play` would say there is none and give him up half way */ if (/^climb (aboard|out)/i.test(hand) && !seas.some((s) => s.wet(goal))) return over(); if (Math.hypot(goal.x - p.position.x, goal.z - p.position.z) < near && goal.y - p.position.y < 1.6 /* the bed may be far below him */ && !on(goal)) { this.v.vector('move', 0, 0); return true; } this.steers(goal, 0); return false; } // straight there, for in the water no way leads round anything
    const here = on(p.position), there = on(goal); if (here === there) return null;
    const b = this.bridge; if (g.time - b.at > 1 || g.time < b.at || b.to.distanceTo(goal) > 1) this.bridge = { to: goal.clone(), at: g.time, q: Bot.gangway?.(g, p as never, goal, g.world.path(p.position, goal)) ?? null }; const { q } = this.bridge; if (!q) return null;
    const at = (s: Gangway['from']): Vector3 => (s.on ? s.on.localToWorld(s.at.clone()) : s.at.clone()), from = at(q.from), rail = at(q.rail), d = Math.hypot(from.x - p.position.x, from.z - p.position.z);
    if (/^(climb aboard|step ashore)/i.test(hand) && d < 1.6) return over(); if (d > 0.5) { const way = q.way; while (way.length > 1 && Math.hypot(way[0]!.x - p.position.x, way[0]!.z - p.position.z) < 0.55) way.shift(); this.steers(way.length > 1 ? way[0]! : from, d < 1 ? 0.5 : 0.95); } else this.steers(rail, 0.15); return false;
  }
  /** Turns there as it walks, or swims. */
  private steers(to: Vector3, pace: number): void { const p = this.g.player, want = Math.atan2(to.x - p.position.x, -(to.z - p.position.z)) / RAD, off = wrap(want - p.heading), filmed = (p as any).filmed as boolean, way = filmed ? wrap(want - (p as any).view) : off, k = pace || 0.95; if (!filmed) this.v.look('look', -Math.sign(off) * Math.min(3.2, Math.abs(off) * 0.12) * RAD, -(p.pitch + 3) * 0.05 * RAD); this.v.vector('move', Math.sin(way * RAD) * k, Math.cos(way * RAD) * k); }
  private inView(goal: Vector3, what: unknown): boolean {
    const g = this.g, me = g.player.person, skip = [what, (what as any)?.object, g.player, me, me?.object];
    return [1.2, 0.25].some((up) => g.world.sees(this.eyes, goal.clone().setY(goal.y + up), skip));
  }
  /** Metres still to walk along the path to a place, worked out twice a second. */
  private onFoot(goal: Vector3): number {
    const p = this.g.player.position, r = this.walk;
    if (this.g.time - r.at > 0.5 || r.to.distanceTo(goal) > 0.5) {
      let from = p, sum = 0; for (const w of this.g.world.path(p, goal)) { sum += from.distanceTo(w); from = w; }
      this.walk = { to: goal.clone(), at: this.g.time, left: sum + from.distanceTo(goal) };
    }
    return this.walk.left;
  }
  private trap = { at: new Vector3(1e9, 0, 0), when: -99, times: 0, way: 1, until: -1 };
  private walk = { to: new Vector3(1e9, 0, 0), at: -9, left: 0 };
  private runName(): string { return this.g.input.actionNames().includes('run') ? 'run' : this.g.input.actionNames().includes('sprint') ? 'sprint' : 'crouch'; }

  // To a vehicle of g.player.boards and into it; with null he stops and gets out. `door`: free ground beside it, looked for once a second.
  private door = { v: null as Vehicle | null, at: -9, side: null as Vector3 | null };
  board(v: Vehicle | null): boolean {
    const g = this.g, p = g.player, now = p.vehicle, hand = (p as any).atHand as string | null; if (now === v) return true;
    if (now) { // out of the one he is in: stop first, with the handbrake at the end, or the brake would ask for reverse
      this.task('board: get out'); const fast = Math.abs(now.speed) > 2; if (g.input.typeOf('handbrake')) { const astern = isBoat(now) && now.speed < 0; /* what brakes a boat is the other way of her screw */ this.v.set('brake', fast && !astern ? 0.8 : 0); if (isBoat(now)) this.v.set('throttle', fast && astern ? 0.8 : 0); this.v.set('handbrake', !fast); } else if (g.input.typeOf('airbrake')) this.v.set('airbrake', true);
      if (hand && !fast) this.tap(); return false;
    }
    this.task(`board ${this.name(v, v!.position)}`, v!.position.clone(), v);
    if (isBoat(v)) { // over its rail first, to where its wheel is; then he looks at it, or over the bow if he stands right at it
      const helm = v.helm; if (!v.holds(p.position) || Math.hypot(helm.x - p.position.x, helm.z - p.position.z) > 0.9) { if (!this.walkTo({ position: helm, object: v.object } as unknown as Target, { near: 0.8 })) return false; } this.v.vector('move', 0, 0);
      const seat = v.mount('driver'), wheel = seat.getWorldPosition(new Vector3()), at = Math.hypot(wheel.x - p.position.x, wheel.z - p.position.z) > 0.45 ? wheel : helm.clone().add(new Vector3(0, 1.2, -4).applyQuaternion(v.object.quaternion)); if (this.lookAt(at) && hand && ((p as any).usables.some((u: any) => u.what === seat && (p as any).at(u)) /* her wheel, whatever the game calls that */ || !/door|ashore|aboard|^climb/i.test(hand))) this.tap(); return false;
    }
    const door = v!.mount('driver').getWorldPosition(new Vector3()), d = this.door;
    if (d.v !== v || g.time - d.at > 1 || g.time < d.at) { d.v = v; d.at = g.time; d.side = (p as any).exit?.(v) ?? null; }
    // Where one would step out of it, there one gets in as well: free ground beside the door.
    if (Math.hypot(door.x - p.position.x, door.z - p.position.z) > 2.2 && !this.walkTo(d.side ?? door, { near: 0.6 })) return false;
    this.v.vector('move', 0, 0); if (this.lookAt(door) && hand) this.tap(); return false;
  }
  /** One press of the button for "use", and a pause before the next. */
  private tap(): void { if (this.g.time - this.knocked > 0.9) { this.knocked = this.g.time; this.v.press('interact'); } }

  drive(route: Route, o: { kmh?: number; skill?: number } = {}): void {
    const car = this.g.player.vehicle;
    if (!car) fail('autopilot.drive', 'the player is not in a vehicle', 'call g.player.drive(car) in build().');
    this.task('drive');
    const keep = { ...car.controls };
    if (this.line !== route || this.pace !== o.kmh) { this.driver = this.g.vehicles.follow(route, { kmh: o.kmh, skill: o.skill ?? 0.8 }); this.line = route; this.pace = o.kmh; }
    this.driver!.able?.(o.skill ?? 0.8); this.driver!.step(car, 1 / 60);
    const c = car.controls;
    this.v.set('steer', Math.max(-1, Math.min(1, c.steer)));
    this.v.set('throttle', Math.max(0, Math.min(1, c.throttle)));
    this.v.set('brake', Math.max(0, Math.min(1, c.brake)));
    car.controls = keep;
  }
  private driver: { step(car: any, dt: number): void; able?(skill: number): void } | null = null;
  private line: Route | null = null;
  private pace: number | undefined;

  /** At the wheel of a boat: to a place, and there it is brought to a stand. */
  sailTo(to: Place | Target, o: { knots?: number; near?: number } = {}): boolean {
    const boat = this.g.player.vehicle as unknown; if (!isBoat(boat)) fail('autopilot.sailTo', 'the player is not at the wheel of a boat', 'board it first: if (!pad.board(boat)) return; or call g.player.drive(boat) in build().');
    for (const k of ['knots', 'near'] as const) if (o[k] !== undefined && !(o[k]! > 0)) fail('autopilot.sailTo', `"${k}" is ${o[k]}`, `write pad.sailTo([40, -90], { ${k}: 7 }).`); const goal = this.where(to); this.task(`sailTo ${this.name(to, goal)}`, null, to);
    const { there, controls: c } = (boat as Afloat).pilots(goal, o, 1 / 60); this.v.set('steer', c.steer); this.v.set('throttle', c.throttle); this.v.set('brake', c.brake); return there;
  }

  land(strip: Route | { readonly route: Route }, o: { like?: 'beginner' } = {}): boolean {
    const plane = this.g.player.vehicle, route = ((strip as Route)?.at ? strip : (strip as { route: Route })?.route) as Route;
    if (!plane || !Bot.pilot) fail('autopilot.land', 'the player is not in an aircraft', 'call g.player.fly(plane) in build().');
    if (!route?.at) fail('autopilot.land', 'there is no strip to land on', "pass a strip: pad.land(land.strips[1]).");
    if (o.like !== undefined) choose('autopilot.land', 'way of flying', o.like, { beginner: 1 }); this.task('land'); return Bot.pilot(this.g, this, plane, route, o.like);
  }

  flyTo(to: Place, o: { height?: number; kmh?: number } = {}): boolean {
    const plane = this.g.player.vehicle;
    if (!plane || !Bot.flyer) fail('autopilot.flyTo', 'the player is not in an aircraft', 'call g.player.fly(plane) in build().');
    this.task(`flyTo ${this.name(to, this.where(to))}`); return Bot.flyer(this.g, this, plane, to, o);
  }
}
