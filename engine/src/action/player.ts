import { Object3D, Vector3 } from 'three/webgpu';
import type { Facing, Game, Hit, Person, Place, PlayerPart, Surface, Vehicle } from '../contract.ts';
import { fail, options } from '../core/errors.ts';

const RAD = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
interface Usable { what: Object3D | Person | Vector3; label: string; use: () => void; reach: number; hold: number; when: (() => boolean) | null; held: number }
/** What a library person offers when the player wears its body (see people/). */
export interface Puppet { drive(o: { position: Vector3; heading: number; pitch: number; velocity: Vector3; crouch: number; grounded: boolean; aiming: boolean }, dt: number): void }

/** The body the player steers: on foot, at a wheel or at a stick. The camera is somebody else's business. */
export class Player implements PlayerPart {
  frozen = false;
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  heading = 0;
  pitch = 0;
  health = 100;
  fear = 0;
  person: Person | null = null;
  vehicle: Vehicle | null = null;
  torch = { on: false, battery: 1, drain: 0 };
  private readonly none = this.torch;
  /** The game gave the player one, lit or not. */
  hasTorch = false;
  carry: string[] = [];
  grounded = true;
  crouching = false;
  /** 0 rested .. 1 out of breath. */
  tired = 0;
  /** What is underfoot. */
  surface: Surface = 'dirt';
  /** Aim down the sights: slower, steadier. Set by the weapons. */
  aiming = false;
  height = 1.78;
  private g: Game;
  private mode: 'none' | 'walk' | 'drive' | 'fly' = 'none';
  private o = { speed: 1.75, run: 4.6, jump: true, stamina: 14, health: 100 };
  private feet = { position: this.position, velocity: this.velocity, radius: 0.27, height: 1.78 };
  private usables: Usable[] = [];
  private stride = 0;
  private lens = 1;
  private manual = false;
  private since = 10;
  private focus: Usable | null = null;

  constructor(g: Game) { this.g = g; }
  get alive(): boolean { return this.health > 0; }
  get speed(): number { return this.vehicle ? Math.abs(this.vehicle.speed) : Math.hypot(this.velocity.x, this.velocity.z); }

  walk(opts: { at?: Place; facing?: Facing; as?: string; health?: number; speed?: number; run?: number; jump?: boolean; stamina?: number } = {}): void {
    const v = options('player.walk', opts, { at: ['point', [0, 0]], facing: ['number|point', 0], as: 'string?', health: ['positive', 100], speed: ['positive', 1.75], run: ['positive', 4.6], jump: ['boolean', true], stamina: ['positive', 14] });
    this.need(['move', 'look'], 'player.walk', "'walk', 'shooter' or 'camera'");
    this.o = { speed: v.speed, run: Math.max(v.run, v.speed), jump: v.jump, stamina: v.stamina, health: v.health };
    this.health = v.health;
    this.mode = 'walk'; this.vehicle = null;
    this.warp(v.at, v.facing);
    if (v.as) { this.person?.remove(); this.person = this.g.people.add(v.as, { at: [this.position.x, this.position.y, this.position.z], facing: this.heading, name: 'you' }); }
    if (!(this.g.cam as any).holder) this.g.cam.held(this.person ? 'chest' : 'hand');
  }
  drive(car: Vehicle, opts: { gears?: 'automatic' | 'manual' } = {}): void {
    if (!car?.controls) fail('player.drive', 'that is not a vehicle', "pass what g.vehicles.add('sedan_us', { at: [0, 0] }) returned.");
    this.manual = options('player.drive', opts, { gears: ['automatic|manual', 'automatic'] }).gears === 'manual';
    this.need(['steer', 'throttle', 'brake'], 'player.drive', "'drive'");
    car.driver = null; this.vehicle = car; this.mode = 'drive';
    if (!(this.g.cam as any).holder) this.g.cam.mount(car, 'driver');
  }
  fly(plane: Vehicle): void {
    if (!plane?.controls) fail('player.fly', 'that is not an aircraft', "pass what g.vehicles.add('bush_plane', { at: [0, 0] }) returned.");
    this.need(['stick', 'throttle', 'rudder'], 'player.fly', "'fly'");
    plane.driver = null; this.vehicle = plane; this.mode = 'fly';
    if (!(this.g.cam as any).holder) this.g.cam.mount(plane, 'driver');
  }
  private need(actions: string[], where: string, controls: string): void {
    const have = this.g.input.actionNames();
    for (const a of actions) if (!have.includes(a)) fail(where, `the game has no "${a}" action`, `set controls: ${controls} in game({ ... }), or add the action under actions.`);
  }
  warp(at: Place, facing?: Facing): void {
    this.position.copy(this.g.world.point(at));
    this.velocity.set(0, 0, 0);
    if (facing !== undefined) this.heading = this.g.world.heading(facing, this.position);
  }

  usable(what: Object3D | Person | Place, opts: { label: string; use: () => void; reach?: number; hold?: number; when?: () => boolean }): { remove(): void } {
    const v = options('player.usable', opts, { label: 'string', use: 'function', reach: ['positive', 2.1], hold: ['number', 0], when: 'function?' });
    const u: Usable = { what: Array.isArray(what) ? this.g.world.point(what) : (what as any), label: v.label, use: v.use, reach: v.reach, hold: v.hold, when: v.when ?? null, held: 0 };
    if (!u.what) fail('player.usable', 'there is nothing to use', 'pass an object, a person or a place first.');
    this.usables.push(u);
    return { remove: () => { this.usables = this.usables.filter((x) => x !== u); } };
  }
  looking(max = 3): Hit | null {
    const dir = new Vector3(0, 0, -1).applyQuaternion(this.g.cam.quaternion);
    return this.g.world.ray(this.g.cam.position, dir, max, { ignore: this.person ? [this.person, this.person.object] : [] });
  }
  hurt(damage: number, from?: Vector3): void {
    if (!this.alive || !(damage > 0)) return;
    this.health = Math.max(0, this.health - damage);
    this.fear = Math.min(1, this.fear + 0.3 + damage / 120);
    this.since = 0;
    this.g.cam.shake(0.5 + damage / 30);
    this.g.input.rumble({ strong: Math.min(1, 0.4 + damage / 50), weak: 0.5, seconds: 0.25 });
    if (from) { const back = this.position.clone().sub(from).setY(0).normalize().multiplyScalar(Math.min(3, damage / 12)); this.velocity.add(back); }
    if (!this.alive) { this.g.log('player died'); this.person?.hit(1e6, from); this.g.cam.shake(2.5); }
  }

  step(dt: number): void {
    const i = this.g.input;
    this.fear = Math.max(0, this.fear - dt * 0.045);
    this.since += dt;
    if (this.torch.on || this.torch !== this.none) { this.hasTorch = true; void this.g.weapons; } // that part makes the lamp and puts it into the hand
    if (this.torch.on && this.torch.drain > 0) { this.torch.battery = Math.max(0, this.torch.battery - this.torch.drain * dt); if (!this.torch.battery) this.torch.on = false; }
    if (this.mode === 'walk') this.onFoot(dt);
    else if (this.vehicle) this.atWheel(dt);
    if (this.mode !== 'none' && !this.frozen && this.alive) this.using(dt);
    void i;
  }

  private onFoot(dt: number): void {
    const i = this.g.input as any, have = (n: string) => i.actionNames().includes(n), can = !this.frozen && this.alive;
    // A longer lens turns more slowly, so aiming through it stays possible.
    const zoom = this.g.engine.view.electronics.zoom;
    if (zoom !== this.lens) { this.lens = zoom; i.lookScale = 1 / Math.max(1, zoom); }
    const m = can ? i.vector('move') : { x: 0, y: 0 }, l = can ? i.look('look') : { yaw: 0, pitch: 0 };
    this.heading = (((this.heading - l.yaw / RAD) % 360) + 360) % 360;
    this.pitch = clamp(this.pitch + l.pitch / RAD, -82, 82);
    const runKey = have('run') ? 'run' : have('sprint') ? 'sprint' : null;
    if (can && have('crouch')) this.crouching = i.held('crouch'); else if (can && have('steady')) this.crouching = i.held('steady');
    const wantsRun = !!runKey && i.held(runKey) && m.y > 0.3 && !this.crouching && !this.aiming && this.tired < 1;
    // Out of breath: slows down first, then needs a while.
    this.tired = clamp(this.tired + (wantsRun ? dt / this.o.stamina : -dt / (this.o.stamina * 0.7)), 0, 1.02);
    const top = this.crouching ? this.o.speed * 0.5 : wantsRun ? this.o.run * (1 - 0.35 * Math.max(0, this.tired - 0.6) / 0.4) : this.o.speed * (this.aiming ? 0.65 : 1) * (m.y < -0.2 ? 0.8 : 1);
    const slow = { mud: 0.75, snow: 0.8, sand: 0.85, water: 0.6 }[this.surface as string] ?? 1, h = this.heading * RAD, s = Math.sin(h), c = Math.cos(h);
    const wx = (m.x * c + m.y * s) * top * slow, wz = (m.x * s - m.y * c) * top * slow, grip = this.grounded ? (this.surface === 'ice' ? 1.2 : 11) : 1.2, k = 1 - Math.exp(-dt * grip);
    this.velocity.x += (wx - this.velocity.x) * k; this.velocity.z += (wz - this.velocity.z) * k;
    this.velocity.y -= 9.81 * dt;
    if (can && this.o.jump && have('jump') && this.grounded && !this.crouching && i.consume('jump', 0.12)) { this.velocity.y = 3.9; this.grounded = false; }
    this.feet.height = this.crouching ? 1.15 : this.height;
    const r = this.g.world.walk(this.feet, dt);
    this.grounded = r.grounded; this.surface = r.surface;
    if (r.fell > 3.2) { this.g.cam.shake(Math.min(3, r.fell / 4)); this.g.sound.contact('hit', r.surface, this.position, Math.min(1, r.fell / 9)); if (r.fell > 8) this.hurt((r.fell - 8) * 14); }
    if (this.position.y < -200) fail('player', 'fell out of the world', 'there is no ground under the player: add some with g.place or g.world.add before g.player.walk, or start at another place.');
    const v = this.speed;
    if (this.grounded && v > 0.4) { this.stride += v * dt; const len = 0.62 + 0.19 * v; if (this.stride > len) { this.stride -= len; this.g.sound.contact('step', this.surface, this.position, (this.crouching ? 0.25 : 0.4) + v * 0.11); } }
    if (this.person) (this.person as unknown as Puppet).drive?.({ position: this.position, heading: this.heading, pitch: this.pitch, velocity: this.velocity, crouch: this.crouching ? 1 : 0, grounded: this.grounded, aiming: this.aiming }, dt);
  }

  private atWheel(dt: number): void {
    const i = this.g.input as any, car = this.vehicle!, can = !this.frozen && this.alive && !car.wrecked, c = car.controls;
    this.position.copy(car.position); this.heading = car.heading;
    if (this.mode === 'drive') {
      c.steer = can ? i.value('steer') : 0; c.throttle = can ? i.value('throttle') : 0; c.brake = can ? i.value('brake') : 0.3;
      if (i.actionNames().includes('handbrake')) c.handbrake = can && i.held('handbrake');
      if (this.manual && can) { if (i.pressed('shiftUp')) c.gear = car.gear + 1; if (i.pressed('shiftDown')) c.gear = car.gear - 1; }
      if (can && i.actionNames().includes('horn') && i.pressed('horn')) car.horn();
      return;
    }
    const s = can ? i.vector('stick') : { x: 0, y: 0 };
    c.steer = s.x; (c as any).pitch = s.y; (c as any).rudder = can ? i.value('rudder') : 0;
    c.throttle = clamp(c.throttle + (can ? i.value('throttle') : 0) * dt * 0.55, 0, 1); // the lever stays where it is left
    c.brake = can && i.actionNames().includes('airbrake') && i.held('airbrake') ? 1 : 0;
    if (can && i.pressed('flaps')) (car as any).flaps = (((car as any).flaps ?? 0) + 1) % 4;
  }

  /** The nearest usable thing in front gets a prompt; pressing or holding the button uses it. */
  private using(dt: number): void {
    const i = this.g.input as any, key = i.actionNames().includes('interact') ? 'interact' : null;
    if (!key || !this.usables.length) return;
    const eye = this.mode === 'walk' ? new Vector3(this.position.x, this.position.y + (this.crouching ? 0.9 : 1.5), this.position.z) : this.position.clone(), dir = new Vector3(Math.sin(this.heading * RAD), 0, -Math.cos(this.heading * RAD)), p = new Vector3();
    let best: Usable | null = null, score = Infinity;
    for (const u of this.usables) {
      const w = u.what as any;
      if (w instanceof Vector3) p.copy(w); else if (w.isObject3D) { if (!w.parent) continue; w.getWorldPosition(p); } else { p.copy(w.position); p.y += 1.2; }
      const d = Math.hypot(p.x - eye.x, p.z - eye.z), high = Math.abs(p.y - eye.y);
      if (d > u.reach || high > 2.2 || (u.when && !u.when())) { u.held = 0; continue; }
      const facing = d < 0.5 ? 1 : ((p.x - eye.x) * dir.x + (p.z - eye.z) * dir.z) / d;
      if (facing < 0.55) { u.held = 0; continue; }
      const q = d + (1 - facing) * 2;
      if (q < score) { score = q; best = u; }
    }
    this.focus = best;
    if (!best) return;
    (this.g.ui as any).offer?.(key, best.label, best.hold > 0 ? best.held / best.hold : undefined);
    if (best.hold > 0) { best.held = i.held(key) ? best.held + dt : 0; if (best.held >= best.hold) { best.held = 0; this.fire(best); } } else if (i.consume(key)) this.fire(best);
  }
  private fire(u: Usable): void { this.g.log(`used: ${u.label}`); this.g.input.rumble({ strong: 0.15, weak: 0.3, seconds: 0.06 }); u.use(); }
  /** What the prompt is about right now. */
  get atHand(): string | null { return this.focus?.label ?? null; }
}
