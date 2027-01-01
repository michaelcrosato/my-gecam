import { Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Playing, Surface } from '../contract.ts';
import { fail } from '../core/errors.ts';
import { tells } from '../core/link.ts';
import { camOf, handsOf, inNameOf, nearestEye } from '../core/seats.ts';
import { TriggerEffect } from '../input/index.ts';
import type { Car } from './car.ts';
import type { Vehicles } from './index.ts';
import { type Deck, placed, turnOf } from '../world/carry.ts';
import type { World } from '../world/index.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Library sounds this part plays, by what they are for. Any that is missing is simply not heard. */
export const SOUNDS = { squeal: 'tire_squeal', skid: 'tire_skid', gravel: 'tire_gravel', horn: 'car_horn', truckHorn: 'truck_horn', duck: 'duck_horn', wail: 'siren_wail', yelp: 'siren_yelp', hilo: 'siren_hilo', crash: 'car_crash', scrape: 'car_scrape', glass: 'glass_break', start: 'car_start' } as const;
type Sounds = keyof typeof SOUNDS;
interface Ears { engine: { rpm: number; load: number; stop(): void } | null; loops: Map<Sounds, Playing>; steam: { rate: number; stop(): void } | null; cool: number; marked: Vector3[]; shifts: number }
/** Slower than this, m/s, a car stands or is stuck: a touch of Reset puts it back on the road. Faster, and on the road, the button has to be held for so many seconds. */
const SLOW = 30 / 3.6, HOLD = 0.7;
const LOOSE: Partial<Record<Surface, true>> = { gravel: true, dirt: true, grass: true, sand: true, mud: true, leaves: true, snow: true };

/** What goes with one who drives: how his pad hums, where he looks, his lamp switch, and the places where his car stood well. */
interface Hands {
  hum: boolean; readonly look: { yaw: number; pitch: number; lean: number }; held: number; flash: number; jolt: number; triggers: string;
  /** Where his car stood well, some 40 m apart, the place where he got in first, and which car that was. */
  readonly trail: Spot[]; of: Car | null; due: number; /** Steps it has stood on its wheels since. */ stood: number;
  /** The place Reset last went to, and when: pressed again there, it goes further back. */
  readonly went: { at: number; t: number };
  /** How long he has been holding Reset, 0 while he does not, and how long he is still told that it has to be held. */
  wish: number; told: number;
}
/** What driving feels, sounds and leaves behind: motors in the pad, engines, tyres, horns, crashes, smoke, marks on the road. */
export class Feel {
  private v: Vehicles;
  private ears = new Map<Car, Ears>();
  private hands = new Map<unknown, Hands>();
  private at(who: unknown): Hands { let h = this.hands.get(who); if (!h) this.hands.set(who, (h = { hum: false, look: { yaw: 0, pitch: 0, lean: 0 }, held: 0, flash: 0, jolt: 0, triggers: '', trail: [], of: null, due: 0, stood: 0, went: { at: 0, t: -99 }, wish: 0, told: 0 })); return h; }
  constructor(v: Vehicles) { this.v = v; }

  private effects: any;
  /** Smoke, sparks and marks, when that part of the engine is there and its pictures are loaded. */
  private get fx(): any { if (this.effects === undefined) { try { const f = this.has('fx_sprites') ? (this.v.g as any).fx : null; void f?.burst; this.effects = f ?? null; } catch { this.effects = null; } } return this.effects; }
  private has(id: string): boolean { const a = this.v.assets; return !!a?.source?.items?.[id] && a.has(id); }
  private play(s: Sounds, o: { at?: any; gain?: number; rate?: number; loop?: boolean; far?: number }): Playing | null { const id = SOUNDS[s]; if (!this.has(id)) return null; try { return this.v.g.sound.play(id, o); } catch { return null; } }
  /** A sound that lasts: louder, softer, gone. */
  private keep(e: Ears, s: Sounds, car: Car, gain: number, rate = 1, far?: number): void {
    let p = e.loops.get(s); if (gain < 0.02) { if (p) { p.stop?.(0.12); e.loops.delete(s); } return; }
    if (!p) { const q = this.play(s, { at: car, gain, rate, loop: true, ...(far ? { far } : {}) }); if (!q) return; e.loops.set(s, (p = q)); }
    p.gain = gain; p.rate = rate;
  }

  step(dt: number): void {
    const v = this.v, g = v.g, fx = this.fx, driven = v.driven, mine = (c: Car): boolean => driven.some((d) => d.car === c), far = (c: Car): number => nearestEye(g, c.position).far;
    for (const [c, e] of this.ears) if (c.gone || (!mine(c) && far(c) >= 130)) { this.hush(e); this.ears.delete(c); }
    // The nearest few are heard one by one; the rest is the murmur of the road. Those that another copy moves are as near as any.
    const close = v.all.filter((c) => mine(c) || ((!c.rail || c.given) && far(c) < (this.ears.has(c) ? 130 : 110))); /* whoever is heard already is looked after until he is dropped, or his horn would go on for ever */ if (close.length > 9) { close.sort((a, b) => +mine(b) - +mine(a) || far(a) - far(b)); close.length = 9; for (const [c, e] of this.ears) if (!close.includes(c)) { this.hush(e); this.ears.delete(c); } }
    for (const c of close) this.car(c, dt, fx); for (const c of v.all) if (c.given) c.knock.speed = 0; // heard and seen by now
    const hands = driven.filter((d) => !d.who.out); /* whoever is out only watches */ for (const { car, who } of hands) this.player(car, who, dt); for (const [who, h] of this.hands) if (h.hum && !hands.some((d) => d.who === who)) { const i = handsOf(g, who) as any; i.hum('engine', 0, 0); i.hum('road', 0, 0); h.hum = false; this.lets(h, i, hands.some((d) => d.car === h.of)); }
  }
  /** He has got out: a flash of his lamps ends with it, and the pedals under his fingers are plain triggers again. A controller that is off right now keeps what was wished for until it is back. */
  private lets(h: Hands, i: any, taken: boolean): void {
    if (h.of && !taken && !h.of.given) h.of.flashing = false; h.held = h.flash = 0; if (h.triggers && i.dualsense) { i.dualsense.trigger('L2', TriggerEffect.off()); i.dualsense.trigger('R2', TriggerEffect.off()); } h.triggers = '';
  }
  private hush(e: Ears): void { e.engine?.stop?.(); for (const p of e.loops.values()) p.stop?.(0.2); e.steam?.stop(); }

  private car(c: Car, dt: number, fx: any): void {
    const g = this.v.g, b = c.body; let e = this.ears.get(c); if (!e) this.ears.set(c, (e = { engine: null, loops: new Map(), steam: null, cool: 0, marked: [], shifts: c.shifts }));
    if (c.running && !c.gone) { if (!e.engine) { try { e.engine = g.sound.engine(c.spec.sound, c) as any; } catch { e.engine = null; } } if (e.engine) { e.engine.rpm = c.rpm; e.engine.load = b.shifting > 0 ? 0 : b.pull * (b.cut ? 0.2 : 1); } } else if (e.engine) { e.engine.stop?.(); e.engine = null; }
    let skid = 0, lock = 0, loose = 0; const slick = 2.5 * g.sky.wet; /* on water rubber lets go without a sound, and only a fast slide sings */ for (const w of b.wheels) { if (w.load <= 0) continue; const s = clamp((w.slide - 0.85) * 1.1, 0, 1) * clamp((w.vs - slick) / 3, 0, 1); if (LOOSE[w.surface]) loose = Math.max(loose, clamp(w.vs / 6 + Math.abs(c.speed) / 40, 0, 1)); else if (Math.abs(w.spin * w.radius) < Math.abs(c.speed) * 0.25) lock = Math.max(lock, s); else skid = Math.max(skid, s); }
    const wet = 1 - 0.75 * g.sky.wet; this.keep(e, 'squeal', c, skid * 0.75 * wet, 0.86 + 0.22 * clamp(Math.abs(c.speed) / 40, 0, 1)); this.keep(e, 'skid', c, lock * 0.8 * wet, 0.9 + 0.2 * clamp(Math.abs(c.speed) / 35, 0, 1)); this.keep(e, 'gravel', c, loose * 0.6);
    this.keep(e, c.data.horn ? 'duck' : c.spec.mass > 3000 ? 'truckHorn' : 'horn', c, c.honk > 0 ? 0.9 : 0, 0.94 + 0.12 * ((c.nth * 0.37) % 1), 220);
    const code = c.data.beacons === 'jp' ? 'hilo' : (Math.floor((this.v.time + c.nth * 5) / 7) % 3 === 2 ? 'yelp' : 'wail'); for (const s of ['wail', 'yelp', 'hilo'] as const) this.keep(e, s, c, c.siren && !c.wrecked && s === code ? 1 : 0, 1, 700);
    this.keep(e, 'scrape', c, c.knock.scrape > 1.5 && !b.asleep ? clamp(c.knock.scrape / 22, 0.1, 0.8) : 0, 0.9 + 0.2 * clamp(c.knock.scrape / 30, 0, 1));
    // ---- knocks and what flies off
    e.cool -= dt; const hit = c.knock.speed; if (hit > 1.4 && e.cool <= 0) { e.cool = 0.16; at.set(c.knock.x, c.knock.y, c.knock.z); if (hit > 5.5) this.play('crash', { at: at.clone(), gain: clamp(hit / 16, 0.35, 1.2), rate: 0.92 + (c.nth % 5) * 0.04 }); else g.sound.contact?.('hit', 'metal', at, clamp(hit / 6, 0.2, 1)); this.debris(c, fx, at, dir.set(c.knock.nx, c.knock.ny, c.knock.nz), hit); }
    if (c.knock.scrape > 4 && fx && e.cool <= 0.1 && c.knock.surface !== 'grass') { fx.burst?.('sparks', at.set(c.knock.x, c.knock.y, c.knock.z), { size: 0.5, count: Math.round(clamp(c.knock.scrape, 4, 24)), direction: dir.copy(c.velocity).normalize() }); }
    if (!fx) return;
    // ---- smoke from the tyres, dust from loose ground, breath of the exhaust, steam from a broken nose
    if (skid > 0.35 || lock > 0.3 || loose > 0.35) { if ((this.v.tick + c.nth) % 3 === 0) for (const w of b.wheels) if (w.load > 0 && w.slide > 1 && w.vs > 2.2) { const soft = LOOSE[w.surface]; fx.burst?.(soft ? 'dust' : g.sky.wet > 0.4 ? 'splash' : 'tyre', at.set(w.cx, w.cy + 0.06, w.cz), { size: clamp(w.vs / 9, 0.35, 1.3), count: 1, surface: w.surface }); } }
    if (loose > 0.25 && Math.abs(c.speed) > 6 && (this.v.tick + c.nth) % 5 === 0) { const w = b.wheels[2 + ((this.v.tick >> 2) & 1)]; if (w.load > 0) fx.burst?.('dust', at.set(w.cx, w.cy + 0.1, w.cz), { size: clamp(Math.abs(c.speed) / 18, 0.3, 1.4), count: 1, surface: w.surface }); }
    for (let i = 0; i < 4; i++) { const w = b.wheels[i]; if (w.load > 0 && w.slide > 1.05 && w.vs > 2 && !LOOSE[w.surface] && g.sky.wet < 0.3) { const last = (e.marked[i] ??= new Vector3(1e9, 0, 0)); at.set(w.cx, w.cy + 0.004, w.cz); if (last.distanceToSquared(at) > 0.16) { last.copy(at); fx.mark?.('skid', at, dir.set(w.nx, w.ny, w.nz), { size: w.width * 1.1, turn: Math.atan2(c.velocity.x, -c.velocity.z) / RAD }); } } }
    if (!c.wear && (c.damage > 0.5 || c.wrecked)) { if (!e.steam) { try { e.steam = fx.stream?.('steam', this.leak(c), { size: 0.32, rate: 1.5 }) ?? null; } catch { e.steam = null; } } if (e.steam) e.steam.rate = clamp(1 + 2.5 * c.damage - Math.abs(c.speed) * 0.02, 0.6, 3.5); }
  }
  /** Where a broken radiator steams: the front corner away from the driver, so that whoever drives still sees the road. */
  private leak(c: Car): Object3D { const had = c.object.getObjectByName('leak'); if (had) return had; const p = c.data.points, o = new Object3D(), L = c.data.outline; o.name = 'leak'; o.position.set((p.eye_driver?.[0] ?? -0.3) < 0 ? 0.62 : -0.62, ((p.cam_bonnet as number[] | undefined)?.[1] ?? 1) - 0.12, L.from + 0.35); c.object.add(o); return o; }
  private debris(c: Car, fx: any, p: Vector3, n: Vector3, speed: number): void {
    if (!fx) return; if (speed > 2.5) fx.burst?.('sparks', p, { size: clamp(speed / 10, 0.3, 1.4), count: Math.round(clamp(speed * 2, 6, 40)), direction: n }); if (speed > 6.5) { fx.burst?.('glass', p, { size: clamp(speed / 14, 0.4, 1.2), count: Math.round(clamp(speed * 1.6, 8, 40)), direction: n }); this.play('glass', { at: p.clone(), gain: 0.7 }); } if (speed > 9) fx.burst?.('dust', p, { size: 1.2, count: 5 }); void c;
  }
  /** Two vehicles hit each other. */
  clash(a: Car, b: Car, speed: number, x: number, y: number, z: number): void {
    for (const c of [a, b]) { if (speed > c.knock.speed) c.knock.speed = 0; c.clashed = this.v.g.time; } at.set(x, y, z); const e = this.ears.get(a) ?? this.ears.get(b); if (e && e.cool > 0) return; if (e) e.cool = 0.16; const fx = this.fx;
    if (speed > 5) this.play('crash', { at: at.clone(), gain: clamp(speed / 14, 0.35, 1.2) }); else if (speed > 0.8) this.v.g.sound.contact?.('hit', 'metal', at, clamp(speed / 5, 0.2, 1)); this.debris(a, fx, at, dir.set(0, 0.6, 0), speed); for (const c of [a, b]) if (c.player) this.bump(c, speed);
  }
  thud(c: Car, p: Vector3, speed: number): void { tells(this.v.g, 'thud', c, p, speed); this.v.g.sound.contact?.('hit', 'flesh', p, clamp(speed / 10, 0.3, 1)); if (c.player) this.bump(c, speed * 0.25); }

  /** A blow that whoever drives it feels: hands, camera, tape. */
  private bump(c: Car, speed: number): void {
    const g = this.v.g, k = clamp(speed / 14, 0, 1); if (k < 0.06) return; const who = this.v.driven.find((d) => d.car === c)?.who, cam = camOf(g, who); handsOf(g, who).rumble({ strong: clamp(0.3 + k, 0, 1), weak: clamp(0.2 + k * 0.7, 0, 1), seconds: 0.12 + k * 0.4 }); cam.shake(k * 2.6); if (k > 0.45) cam.glitch?.(k * 0.7, 0.15 + k * 0.5);
  }

  /** Only for the car a player sits in: rumble, triggers, looking round, lights, getting back on the road. */
  private player(c: Car, who: any, dt: number): void {
    const g = this.v.g, i = handsOf(g, who) as any, cam = camOf(g, who), me = this.at(who), b = c.body, names = i.actionNames() as string[], v = Math.abs(c.speed), have = (n: string) => names.includes(n); me.hum = true; if (me.of && me.of !== c) this.lets(me, i, this.v.driven.some((d) => d.car === me.of && !d.who.out)); // from one car straight into another
    // ---- pad motors: engine in the light one, road and tyres in the heavy one
    const turn = c.running ? c.rpm / c.spec.red : 0, load = b.shifting > 0 ? 0 : b.pull; let rough = 0, slip = 0; for (const w of b.wheels) if (w.load > 0) { rough = Math.max(rough, w.foot.bump * 26 * clamp(v / 14, 0, 1)); slip = Math.max(slip, clamp((w.slide - 0.75) * 0.8, 0, 1) * clamp(w.vs / 3, 0, 1)); const k = Math.abs(w.knock); if (k > 0.012 && v > 4) me.jolt = Math.max(me.jolt, clamp(k * 7, 0.12, 1)); }
    i.hum('engine', b.cut ? 0.25 : 0, clamp(0.015 + 0.05 * load * turn + (b.cut ? 0.2 : 0), 0, 1)); i.hum('road', clamp(rough * 0.55 + slip * 0.14, 0, 1), clamp(rough * 0.4 + slip * 0.4, 0, 1));
    if (me.jolt > 0) { i.rumble({ strong: clamp(me.jolt * 0.8, 0, 1), weak: clamp(me.jolt * 0.5, 0, 1), seconds: 0.06 }); if (me.jolt > 0.25) cam.shake(me.jolt * 0.6); g.sound.contact?.('hit', b.wheels[0].surface, c.position, me.jolt * 0.5); me.jolt = 0; }
    const e = this.ears.get(c); if (e && e.shifts !== c.shifts) { e.shifts = c.shifts; if (!c.spec.auto) i.rumble({ strong: 0.18, weak: 0.3, seconds: 0.05 }); }
    if (c.knock.speed > 1) this.bump(c, c.knock.speed); if (c.knock.scrape > 2) i.rumble({ strong: 0.25, weak: 0.5, seconds: 0.05 });
    const ds = i.dualsense; i.extras?.add('adaptive triggers'); if (ds?.on) { // the brake pedal gets heavier and shudders when a wheel locks; the throttle goes light when they spin
      const lock = b.brake > 0.3 && b.wheels.some((w) => w.load > 0 && w.sx < -0.2), spin = b.pull > 0.4 && b.wheels.some((w) => w.share > 0 && w.sx > 0.22), key = `${lock}|${spin}|${v > 3}`;
      if (key !== me.triggers) { me.triggers = key; ds.trigger('L2', lock ? TriggerEffect.vibration({ from: 2, strength: 5, hertz: 22 }) : TriggerEffect.feedback({ from: 2, strength: v > 3 ? 4 : 2 })); ds.trigger('R2', spin ? TriggerEffect.vibration({ from: 3, strength: 3, hertz: 30 }) : TriggerEffect.feedback({ from: 5, strength: 1 })); }
    }
    // ---- looking round from the seat
    const o = c.mount('driver'), eyes = have('glance') ? i.vector('glance') : { x: 0, y: 0 }, behind = have('lookBack') && i.held('lookBack'), B = c.data.views?.back, home = (o.userData.place ??= o.position.clone()) as Vector3, inner = Math.sign(home.x || -1) * -1, over = B && Math.abs(B[0]) > c.plan.half ? -inner : inner, // over the shoulder next to the middle of the car; where a wall is behind him he leans out of his window
      yaw = behind ? (B ? (over > 0 ? B[3] : B[3] - 360) : 158) : eyes.x * 78, pitch = behind ? (B ? B[4] + 4.5 : -4) : eyes.y * 26, k = 1 - Math.exp(-dt * 9); me.look.lean += ((behind && B ? 1 : 0) - me.look.lean) * k; if (B) { if (me.look.lean > 0.002) o.position.set(home.x + (B[0] - home.x) * me.look.lean, home.y + (B[1] - home.y) * me.look.lean, home.z + (B[2] - home.z) * me.look.lean); else o.position.copy(home); } me.look.yaw += (yaw - me.look.yaw) * k; me.look.pitch += (pitch - me.look.pitch) * k;
    if (Math.abs(me.look.yaw) + Math.abs(me.look.pitch) > 0.05 || o.userData.turned) { o.quaternion.setFromAxisAngle(UP, -me.look.yaw * RAD).multiply(o.userData.home).multiply(tilt.setFromAxisAngle(X, me.look.pitch * RAD)); o.userData.turned = Math.abs(me.look.yaw) + Math.abs(me.look.pitch) > 0.05; }
    // ---- lights: a tap flashes them, holding switches them. In a car that another copy moves that copy answers the keys, or it would be done twice
    if (have('headlights') && !c.given) { if (i.held('headlights')) { me.held += dt; if (me.held > 0.55 && me.held - dt <= 0.55) { c.lights = c.lights === 'off' ? 'low' : c.lights === 'low' ? 'high' : 'off'; me.flash = 0; } } else { if (me.held > 0 && me.held < 0.55) me.flash = 0.62; me.held = 0; } }
    me.flash = Math.max(0, me.flash - dt); if (!c.given) c.flashing = me.flash > 0.4 || (me.flash > 0 && me.flash < 0.24);
    // ---- always a way out: the last place where it stood well
    const T = me.trail, now = (): Spot => new Spot(c, !!LOOSE[b.wheels[0].surface], (g.world as World).carry?.deck(c) ?? null); if (me.of !== c) { me.of = c; T.length = 0; T.push(now()); me.due = 0; me.stood = 0; }
    else if (me.stood < 14 && c.grounded && ++me.stood === 14) T[0] = now(); // what it stands on, the deck of a ferry, is known a fifth of a second later (world/carry.ts looks that seldom while nothing moves)
    if ((me.due -= dt) <= 0 && b.grounded === 4 && b.uy > 0.92 && v > 4 && c.slide < (LOOSE[b.wheels[0].surface] ? 0.6 : 0.2)) { me.due = 1.2; const s = now(), n = T.length; if (n > 1 && apart(T[n - 1], T[n - 2]) < 40) T[n - 1] = s; else T.push(s); if (T.length > 16) T.splice(1, 1); }
    // R lies beside F, and Create beside Square: at speed and on the road one touch must not throw a race away. There it has to be held, and says so. Slow, stuck, beside the road or on his roof he is back at once.
    let wants = false; if (!have('reset') || who.frozen || who.alive === false) me.wish = me.told = 0;
    else {
      if (i.pressed('reset')) { me.wish = 1e-6; me.told = 1.4; } else if (me.wish > 0) me.wish = i.held('reset') ? me.wish + dt : 0;
      const lost = v < SLOW || b.uy < 0.5 || (b.grounded > 0 && b.wheels.every((w) => w.load <= 0 || LOOSE[w.surface]) && T.some((s) => !s.soft)); wants = me.wish > 0 && (lost || me.wish >= HOLD); me.told = wants ? 0 : me.told - dt;
      if (me.told > 0) inNameOf(g, who, () => (g.ui as any)?.offer?.('reset', 'Back on the road', me.wish / HOLD));
    }
    if (wants) { me.wish = 0; if (this.v.time - me.went.t > 1) { if (c.given) me.went.t = this.v.time; else this.back(c, me, cam); inNameOf(g, who, () => g.log('player reset the car')); } } // a double tap is one wish
    else if (!c.given && b.grounded === 0 && this.v.tick % 30 === 0 && c.position.y < T[T.length - 1].y - 8 && (g.world.ground(c.position.x, c.position.z, c.position.y + 1) as { none?: true }).none) { inNameOf(g, who, () => g.log(`the player's car fell out of the world at ${c.position.x.toFixed(0)}, ${c.position.z.toFixed(0)}: there is no ground. It is back where it last stood.`)); this.back(c, me, cam); }
  }
  /** The last place where it stood well. Firm ground close by comes first: that is the road it came off. On gravel or in snow, gravel and snow will do. */
  private back(c: Car, me: Hands, cam: { cut(change: () => void): void }): void {
    const own = c.onReset?.(); if (own) { if (!own.at) fail('vehicle.onReset', 'what it gave back is no place', 'give { at: [x, y, z], facing: 90 }, or nothing for the place the engine has chosen.'); me.trail.length = 0; me.of = null; me.went.t = this.v.time; cam.cut(() => { c.place(own.at, own.facing ?? c.heading, 0); if (c.controls.gear !== undefined) c.controls.gear = c.gear; }); return; }
    const T = me.trail, w = me.went, p = c.position; let k = T.length - 1;
    if (this.v.time - w.t < 20 && w.at < T.length && apart(T[w.at], p) < 15) for (k = Math.max(0, w.at - 1); k > 0 && apart(T[k], T[w.at]) < 30; k--); // again, and still here: further back
    else for (let i = k; i >= 0; i--) if (!T[i].soft && apart(T[i], p) < 120) { k = i; break; }
    const s = T[k]; T.length = k + 1; w.at = k; w.t = this.v.time; me.due = 1.2; cam.cut(() => { c.place([s.x, s.y + 0.1, s.z], s.h, 0); if (c.controls.gear !== undefined) c.controls.gear = c.gear; /* a lever he had just moved is moved back as well */ });
  }
}
/** Where a car stood well. On a ferry that is a place on its deck, wherever it has got to since. */
class Spot {
  readonly soft: boolean; private readonly on: Deck | null; private readonly at: Vector3; private readonly faces: number;
  constructor(c: Car, soft: boolean, on: Deck | null) { this.soft = soft; this.on = on; this.at = c.position.clone(); this.faces = c.heading; if (on) { const m = placed(on); this.at.applyMatrix4(inv.copy(m).invert()); this.faces -= turnOf(m); } }
  private get now(): Vector3 { return this.on ? at.copy(this.at).applyMatrix4(placed(this.on)) : this.at; }
  get x(): number { return this.now.x; } get y(): number { return this.now.y; } get z(): number { return this.now.z; } get h(): number { return this.faces + (this.on ? turnOf(placed(this.on)) : 0); }
}
const apart = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const at = new Vector3(), inv = new Matrix4(), dir = new Vector3(), UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), tilt = new Quaternion();
