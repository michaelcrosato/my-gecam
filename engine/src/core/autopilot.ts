import { Vector3 } from 'three/webgpu';
import type { Game, Pad, Person, Place, Route, Target, Vehicle } from '../contract.ts';
import type { VirtualSource } from '../input/input.ts';
import { fail } from './errors.ts';

const RAD = Math.PI / 180;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** The bot's hands: presses the same actions a player would, with a person's pace and small mistakes. */
export class Bot implements Pad {
  /** How to land an aircraft: put here by the aircraft themselves, so that games without them do not carry it. */
  static pilot: ((g: Game, pad: Pad, plane: Vehicle, route: Route) => boolean) | null = null;
  private g: Game;
  private v: VirtualSource;
  private route: { to: Vector3; way: Vector3[]; at: number } | null = null;
  private stuck = 0;
  private knocked = -9;
  private was = new Vector3();
  constructor(g: Game) { this.g = g; this.v = g.input.bot; }
  set(action: string, value: number | boolean): void { this.v.set(action, value); }
  press(action: string, seconds = 0): void { this.v.press(action, seconds); }
  vector(action: string, x: number, y: number): void { this.v.vector(action, x, y); }
  look(action: string, yaw: number, pitch: number): void { this.v.look(action, yaw, pitch); }
  clear(): void { this.v.clear(); this.route = null; }

  private where(t: Place | Target): Vector3 {
    if (t instanceof Vector3) return t.clone();
    if (Array.isArray(t)) return this.g.world.point(t);
    const p = (t as any)?.position;
    if (!p) fail('autopilot', 'the target is not a place or a thing', 'pass [x, z], a Vector3, a person, a vehicle or an object.');
    return (t as any).isObject3D ? (t as any).getWorldPosition(new Vector3()) : p.clone();
  }

  lookAt(what: Place | Target, o: { speed?: number } = {}): boolean {
    const p = this.g.player, to = this.where(what), eye = this.g.cam.position;
    if (typeof (what as any)?.joint === 'function') (what as Person).joint('chest').getWorldPosition(to); else if ((what as any)?.object) to.y += 1.3; // people wherever their chest is, also on the ground
    const yaw = wrap((Math.atan2(to.x - eye.x, -(to.z - eye.z)) / RAD) - p.heading), pitch = Math.atan2(to.y - eye.y, Math.hypot(to.x - eye.x, to.z - eye.z)) / RAD - p.pitch;
    const max = (o.speed ?? 150) / 60, ease = (d: number) => Math.sign(d) * Math.min(max, Math.abs(d) * 0.14 + 0.05);
    if (Math.abs(yaw) > 0.4 || Math.abs(pitch) > 0.4) this.v.look('look', -ease(yaw) * RAD, ease(pitch) * RAD);
    return Math.abs(yaw) < 3 && Math.abs(pitch) < 3;
  }

  shoot(who: Person): boolean {
    const g = this.g, eye = g.cam.position, me = g.player.person, chest = who.joint('chest').getWorldPosition(new Vector3()), mine = [g.player, me, me?.object];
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
    // Near means near on foot and in view: three metres away behind a wall or a closed door is not there yet.
    if (d < near && Math.abs(goal.y - p.position.y) < 1.6 && (d < 0.8 || (this.onFoot(goal) < near * 1.6 + 0.8 && this.inView(goal, to)))) { this.v.vector('move', 0, 0); this.v.set('run' in (this.g.input as any).actionNames?.() ? 'run' : this.runName(), false); this.route = null; return true; }
    if (!this.route || this.route.to.distanceTo(goal) > 1 || this.g.time - this.route.at > 2.5 || !this.route.way.length) this.route = { to: goal, way: this.g.world.path(p.position, goal), at: this.g.time };
    const way = this.route.way;
    while (way.length > 1 && Math.hypot(way[0].x - p.position.x, way[0].z - p.position.z) < 0.55) way.shift();
    const next = way[0] ?? goal, want = Math.atan2(next.x - p.position.x, -(next.z - p.position.z)) / RAD, off = wrap(want - p.heading);
    this.v.look('look', -Math.sign(off) * Math.min(3.2, Math.abs(off) * 0.12) * RAD, -(p.pitch + 3) * 0.05 * RAD);
    // Walk where the path leads even while still turning, as people do.
    this.v.vector('move', Math.sin(off * RAD) * 0.95, Math.cos(off * RAD) * 0.95);
    this.v.set(this.runName(), !!o.run && Math.abs(off) < 40);
    // Doors in the way are opened, locked ones kicked in, as the prompt offers it.
    const hand = (p as any).atHand as string | null;
    if (hand && /door/i.test(hand) && !/^close/i.test(hand) && this.g.time - this.knocked > 0.9) { this.knocked = this.g.time; this.v.press('interact'); }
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
  private inView(goal: Vector3, what: unknown): boolean {
    const g = this.g, me = g.player.person, skip = [what, (what as any)?.object, g.player, me, me?.object];
    return [1.2, 0.25].some((up) => g.world.sees(g.cam.position, goal.clone().setY(goal.y + up), skip));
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

  drive(route: Route, o: { kmh?: number; skill?: number } = {}): void {
    const car = this.g.player.vehicle;
    if (!car) fail('autopilot.drive', 'the player is not in a vehicle', 'call g.player.drive(car) in build().');
    const keep = { ...car.controls };
    if (this.line !== route || this.pace !== o.kmh) { this.driver = this.g.vehicles.follow(route, { kmh: o.kmh, skill: o.skill ?? 0.8 }); this.line = route; this.pace = o.kmh; }
    this.driver!.step(car, 1 / 60);
    const c = car.controls;
    this.v.set('steer', Math.max(-1, Math.min(1, c.steer)));
    this.v.set('throttle', Math.max(0, Math.min(1, c.throttle)));
    this.v.set('brake', Math.max(0, Math.min(1, c.brake)));
    car.controls = keep;
  }
  private driver: { step(car: any, dt: number): void } | null = null;
  private line: Route | null = null;
  private pace: number | undefined;

  land(route: Route): boolean {
    const plane = this.g.player.vehicle;
    if (!plane || !Bot.pilot) fail('autopilot.land', 'the player is not in an aircraft', 'call g.player.fly(plane) in build().');
    if (!route?.at) fail('autopilot.land', 'there is no strip to land on', "pass a strip's route: pad.land(land.strips[1].route).");
    return Bot.pilot(this.g, this, plane, route);
  }

  flyTo(to: Place, o: { height?: number; kmh?: number } = {}): boolean {
    const plane = this.g.player.vehicle;
    if (!plane) fail('autopilot.flyTo', 'the player is not in an aircraft', 'call g.player.fly(plane) in build().');
    const goal = this.where(to), p = plane.position, d = Math.hypot(goal.x - p.x, goal.z - p.z), height = o.height ?? goal.y;
    const turn = wrap(Math.atan2(goal.x - p.x, -(goal.z - p.z)) / RAD - plane.heading), bank = Math.max(-32, Math.min(32, turn * 0.9)), roll = ((plane as any).bank as number) ?? 0;
    const climb = Math.max(-9, Math.min(8, (height - p.y) * 0.09)), pitch = ((plane as any).pitch as number) ?? 0;
    this.v.vector('stick', Math.max(-1, Math.min(1, (bank - roll) * 0.035)), Math.max(-1, Math.min(1, (climb - pitch) * 0.07 + Math.abs(roll) * 0.004)));
    const want = (o.kmh ?? 170) / 3.6;
    this.v.set('throttle', Math.max(-1, Math.min(1, (want - plane.speed) * 0.2)));
    return d < 60;
  }
}
