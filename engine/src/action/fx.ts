import { Color, Group, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Cam } from '../camera/index.ts';
import type { Effect, FxPart, Game, Hit, Place, Surface } from '../contract.ts';
import { Assets } from '../core/assets.ts';
import { choose, fail, options } from '../core/errors.ts';
import { follows } from '../core/link.ts';
import type { Random } from '../core/random.ts';
import { eyesOf, handsOf, lensesOf, looksOf, nearestEye, playersOf } from '../core/seats.ts';
import { Lamp } from '../light/lamps.ts';
import { texture } from '../props/load.ts';
import type { View } from '../render/view.ts';
import type { World } from '../world/index.ts';
import { type BitKind, Bits } from './bits.ts';
import { FarFires } from './farfire.ts';
import { LensDrops } from './lens.ts';
import { type MarkKind, Marks } from './marks.ts';
import { DUST, R } from './recipes.ts';
import { type Passing, type Recipe, Sprites, type Strip } from './sprites.ts';
import { Falling } from './weather.ts';

interface Sheets { sprites: any; marks: any; normal: any; size: [number, number]; strips: Record<string, Strip> }
Assets.loader('fx', async (item, get): Promise<Sheets> => {
  const [sprites, marks, normal] = await Promise.all([texture(await get('sprites'), item.files.sprites, { of: item.id }), texture(await get('marks'), item.files.marks, { of: item.id, srgb: true }), texture(await get('normal'), item.files.normal, { of: item.id })]);
  return { sprites, marks, normal, size: item.data!.size, strips: item.data!.strips };
});

const EFFECTS: Record<Effect, string> = { smoke: '', steam: '', dust: '', fire: '', embers: '', sparks: '', muzzle: '', glass: '', splinters: '', blood: '', splash: '', exhaust: '', breath: '', leaves: '', explosion: '', tyre: '' };
/** Where a foot leaves its print, and how bright that is beside the sheet's dark tread: a hole in the snow lies in shadow, mud is black and wet. */
const TREAD: Partial<Record<Surface, number>> = { snow: 2.4, sand: 2.2, mud: 0.5 };
const MARKS: Record<MarkKind, string> = { bullet: '', crack: '', scorch: '', blood: '', footprint: '', skid: '', oil: '' };
/** Puffs, flames or drops per second of a stream at rate 1. */
const RATE: Record<Effect, number> = { smoke: 5, steam: 16, dust: 9, fire: 13, embers: 14, sparks: 90, muzzle: 10, glass: 12, splinters: 8, blood: 26, splash: 60, exhaust: 11, breath: 0.3, leaves: 5, explosion: 0.3, tyre: 26 };
const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0), v = new Vector3(), w = new Vector3(), u = new Vector3(), e = new Vector3(), s = new Vector3(), q = new Quaternion();
/** Of streams only: these live through a whole step while the ones above are used and used again. */
const move = new Vector3(), vel = new Vector3(), heading = new Vector3(), spot = new Vector3(), base = new Vector3(), over = new Vector3(), toss = new Vector3();

interface Stream { kind: Effect; /** Its own colour, instead of what such a thing has. */ dye: Dye | null; on: Object3D | Vector3; size: number; rate: number; per: number; debt: number; last: Vector3; at: Vector3; lamp: Lamp | null; sound: any; heat: number; time: number; floor: number; floorAt: Vector3; stopped: boolean; /** What the game has got for it: whoever ends it otherwise ends it through this, for that is told to the other copies. */ handle: { stop(fade?: number): void } | null; /** What it hangs on has been in the world. */ there: boolean; /** Under a cloud of powder, 0..1: its light no longer gets far. */ choked: number }

type Dye = readonly [number, number, number];
/** What can have a colour of the game's choice: what only throws back the light that falls on it. */
const DYES = { smoke: 1, steam: 1, dust: 1, exhaust: 1, tyre: 1, splash: 1 } as const;
function dyeOf(where: string, kind: Effect, color: string | undefined): Dye | null {
  if (color === undefined) return null; if (!Object.hasOwn(DYES, kind)) fail(where, `"${kind}" has a colour of its own`, `leave color out; ${Object.keys(DYES).join(', ')} take one.`);
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) fail(where, `"${color}" is not a colour`, "write it as '#c8401e', signal orange for example."); const c = new Color(color); return [c.r, c.g, c.b];
}
/** Smoke, fire, sparks, dust, glass, blood, water, weather, and the marks they leave. All of it is lit by the lamps of the scene. */
export class Fx implements FxPart {
  readonly sprites: Sprites;
  readonly bits: Bits;
  readonly marks: Marks;
  readonly weather: Falling;
  /** Drops on the camera's glass, 0..1: rain on the lens. They dry when it goes back to 0. */
  lens = 0;
  private glassy: LensDrops | null = null;
  /** On a divided screen the lenses after the first: rain that falls round them, drops that run down them. */
  private readonly others = new Map<View, { weather: Falling; glassy: LensDrops | null; puffs: Passing }>();
  private other(view: View) { let o = this.others.get(view); if (!o) { const weather = new Falling({ top: this.roofs, built: this.built }); this.hold.add(weather.drops, weather.splashes); this.others.set(view, (o = { weather, glassy: null, puffs: { last: new Vector3(), seen: false } })); } return o; }
  private readonly roofs = (x: number, z: number): number => { const h = this.g.world.ray(v.set(x, 300, z), DOWN, 700, { people: false, vehicles: 'block' }); return h ? h.point.y : -1e4; };
  private readonly built = (): number => (this.g.world as World).fixed;
  private g: Game;
  private rng: Random;
  private rnd: () => number;
  private streams: Stream[] = [];
  /** Quick ones are counted in pictures: `parts` is the share of its light each of the next pictures catches. */
  private flashes: { lamp: Lamp; lm: number; age: number; life: number; filmed: boolean; quick: boolean; parts: number[] }[] = [];
  private hold = new Group();
  private pictures = 0;
  private ticks = 0;
  private drips = 0;
  private breathing: number[] = [];
  private wind = new Vector3();
  private gust = 0;
  private lastCase = -1;
  /** Minds see by fires. So how each of them flickers comes from the run and from how many there were, not from the dice of the effects: these depend on pictures and on what the player has set. */
  private fires = 0;

  constructor(g: Game) {
    this.g = g;
    this.rng = g.rng.fork('fx'); this.rnd = this.rng.next;
    const a = (g as any).assets.get('fx_sprites', 'fx', 'fx') as Sheets;
    this.sprites = new Sprites(a.sprites, a.strips, a.size);
    this.marks = new Marks(a.marks, a.normal);
    this.bits = new Bits((p) => { const h = g.world.ray(v.set(p.x, p.y + 0.06, p.z), DOWN, 40, { people: false, vehicles: 'block' }); return h ? { y: h.point.y, surface: h.surface } : { y: -1e4, surface: 'dirt' }; });
    this.bits.onLand = (k, at, surface, speed) => this.landed(k, at, surface, speed);
    this.weather = new Falling({ top: this.roofs, built: this.built });
    this.hold.name = 'fx';
    this.hold.add(this.sprites.mesh, this.marks.mesh, this.bits.object, this.weather.drops, this.weather.splashes, this.distant.mesh);
    // Lamps that are always in the list, almost off: the light keeps recognising all the others when one of these flashes.
    for (let i = 0; i < 4; i++) { const quick = i < 2, lamp = new Lamp({ kind: 'bulb', lm: 1, kelvin: quick ? 3000 : 2300, radius: quick ? 0.05 : 0.35 }); lamp.level = 1e-7; lamp.position.set(0, -500, 0); lamp.brief = quick; lamp.userData.reckoned = true /* nobody's mind sees by the light of a moment: how long and how bright it is hangs on the camera and on what the player has set */; this.hold.add(lamp); this.flashes.push({ lamp, lm: 0, age: 9, life: 0, filmed: true, quick, parts: [] }); }
    g.scene.add(this.hold);
  }

  // ------------------------------------------------------------------------------------------------ calls for games
  burst(kind: Effect, at: Place, o: { size?: number; direction?: Vector3; count?: number; surface?: Surface; color?: string } = {}): void {
    choose('fx.burst', 'effect', kind, EFFECTS);
    const x = options('fx.burst', o, { size: ['positive', 1], direction: 'any?', count: 'positive?', surface: 'string?', color: 'string?' }), p = this.point(at, 'fx.burst'), dye = dyeOf('fx.burst', kind, x.color);
    if (x.surface && !(x.surface in DUST)) choose('fx.burst', 'surface', x.surface, DUST);
    if (x.direction && !Number.isFinite(x.direction.x + x.direction.y + x.direction.z)) fail('fx.burst', 'the direction is broken', 'pass a Vector3 with numbers in it, for example hit.normal.');
    const dir = x.direction ? u.copy(x.direction).normalize() : u.set(0, 1, 0);
    this.dye = dye; this.make(kind, p.clone(), dir.clone(), x.size, x.count && Math.min(x.count, 4096), x.surface); /* there is room for no more */ this.dye = null;
  }

  stream(kind: Effect, on: Object3D | Place, o: { size?: number; rate?: number; color?: string } = {}): { rate: number; stop(): void } {
    choose('fx.stream', 'effect', kind, EFFECTS);
    const x = options('fx.stream', o, { size: ['positive', 1], rate: ['number', 1], color: 'string?' }), dye = dyeOf('fx.stream', kind, x.color);
    if (!on) fail('fx.stream', 'there is nothing to stream from', 'pass an object (car.mount("exhaust"), a mesh) or a place such as [2, 0, -4].');
    const thing = (on as Object3D).isObject3D ? (on as Object3D) : this.point(on as Place, 'fx.stream').clone(), at = this.where(thing, new Vector3());
    const st: Stream = { kind, dye, on: thing, size: x.size, rate: Math.max(0, x.rate), per: RATE[kind], debt: 1, last: at.clone(), at, lamp: null, sound: null, heat: 0, time: (kind === 'fire' ? this.g.rng.fork(`fire ${this.fires++}`).next() : this.rnd()) * 50, floor: -1e4, floorAt: new Vector3(1e9, 0, 0), stopped: false, handle: null, there: (thing as Object3D).isObject3D && this.within(thing as Object3D), choked: 0 };
    if (kind === 'fire') { st.lamp = new Lamp({ kind: 'bulb', lm: 2600 * x.size ** 2, kelvin: 1950, radius: 0.13 * x.size }); st.lamp.level = 1e-7; this.hold.add(st.lamp); st.sound = this.sound(x.size > 1.7 ? 'fire_big' : 'fire_camp', thing, { loop: true, gain: Math.min(2, 0.4 + x.size * 0.5) }); }
    const back = { get rate() { return st.rate; }, set rate(r: number) { if (typeof r !== 'number' || Number.isNaN(r)) fail('fx.stream', `the rate would become ${String(r)}`, 'give a number: 1 is the usual, 0 none.'); st.rate = Math.max(0, r); }, stop: (fade?: unknown): void => { if (st.stopped) return; st.stopped = true; st.sound?.stop?.(typeof fade === 'number' ? fade : 1.5); } }; // a game may hand `s.stop` to whatever calls it back
    st.handle = back; this.streams.push(st); return back;
  }

  mark(kind: MarkKind, at: Place, normal: Vector3, o: { size?: number; turn?: number } = {}): void {
    choose('fx.mark', 'mark', kind, MARKS);
    const x = options('fx.mark', o, { size: 'positive?', turn: 'number?' }), p = this.point(at, 'fx.mark');
    if (!((normal as any)?.lengthSq?.() > 1e-6)) fail('fx.mark', 'the normal has no direction', 'pass the way the surface faces: hit.normal, or new THREE.Vector3(0, 1, 0) for a floor.');
    const h = kind === 'bullet' || kind === 'crack' || kind === 'blood' ? this.g.world.ray(w.copy(p).addScaledVector(normal, 0.04), v.copy(normal).negate(), 0.1) : null;
    this.marks.add(kind, p, normal, this.rnd, { ...x, surface: h?.surface, on: h?.vehicle ? h.vehicle.object : null, tone: kind === 'footprint' ? TREAD[this.g.world.ground(p.x, p.z, p.y + 0.4).surface] : undefined });
  }

  /** A foot has come down at a point, `heading` in degrees: people and players call this at every step. Snow, sand and mud keep the print. */
  tread(surface: Surface, at: { x: number; y: number; z: number }, heading: number, size = 0.3): void {
    const tone = TREAD[surface]; if (tone === undefined || nearestEye(this.g, at).far > 40) return;
    const W = this.g.world as World, h = W.ray(v.set(at.x, at.y + 0.4, at.z), DOWN, 1.4, { people: false, vehicles: 'block' }); if (h) this.marks.add('step', h.point, h.normal, this.rnd, { turn: heading, size, tone, cell: 11, on: h.object && W.moves(h.object) ? h.object : null });
  }

  /** What a bullet does where it hits: hole, dust, chips, sparks, splinters, glass, by surface. `energy` 1 = pistol, 3 = rifle. */
  impact(h: Hit, direction: Vector3, energy = 1): void {
    const { point: p, normal: n, surface: f } = h, rnd = this.rnd, k = Math.min(1.7, 0.75 + energy * 0.28), into = v.copy(direction).normalize(), off = w.copy(into).addScaledVector(n, -2 * into.dot(n)).lerp(n, 0.55).normalize().clone(), dust = DUST[f];
    if (h.person || f === 'flesh') { this.make('blood', p.clone(), off, 0.7 + 0.3 * energy); return; }
    if (f === 'water') { this.make('splash', p.clone(), UP.clone(), 0.5 * k); return; }
    this.marks.add('bullet', p, n, rnd, { surface: f, on: h.vehicle ? h.vehicle.object : h.object });
    if (f === 'glass') { this.make('glass', p.clone(), off, 0.35 * k, 9); return; }
    const hard = f === 'concrete' || f === 'asphalt' || f === 'tile' || f === 'ice' || f === 'gravel', soft = !hard && f !== 'metal' && f !== 'wood';
    if (f !== 'metal') {
      this.puffs(R.dust, p, off, { n: soft ? 5 : 6, speed: [0.6, 3.4], spread: 0.5, scale: k * (soft ? 0.9 : 1), color: dust });
      this.puffs(R.dustSlow, p, off, { n: 2, speed: [0.2, 0.7], spread: 0.8, scale: k * 0.7, color: dust });
      this.puffs(R.grit, p, off, { n: Math.round(10 * k), speed: [1.5, 7], spread: 0.65, scale: k, color: dust, floor: true });
    }
    if (f === 'wood') this.chips('splinter', p, off, Math.round(5 * k), 3.2, dust);
    if (hard) this.chips('chunk', p, off, Math.round(5 * k), 3.4, dust, 0.008);
    // Copper and steel strike fire on metal and stone; not every time.
    if (f === 'metal' || (hard && rnd() < 0.5)) { this.puffs(R.spark, p, off, { n: Math.round((f === 'metal' ? 26 : 8) * k), speed: [2, 13], spread: 0.55, scale: 1, floor: true }); if (f === 'metal') this.puffs(R.gunSmoke, p, n, { n: 1, speed: [0.2, 0.5], spread: 0.5, scale: 0.7 }); this.flash(p, 90, 0.03, 0.02, off); }
  }

  /** The player wants no flashes. Then nothing here is brighter than what the camera takes for white (cd/m2), its light comes and goes within half a second, and guns show their flame twice a second. */
  private get soft(): boolean { return this.g.engine.flashes < 1; }
  private get white(): number { return 1 / Math.max(this.open, this.g.engine.view.settings?.exposure ?? 1e-6); }
  /** How far open the camera has been lately. It closes when guns light up a room, and what it takes for white then would let in more light, for which it would close again. */
  private open = 0;
  private flamed = -9;
  /** Light for a moment. Muzzle flashes and short circuits: a hard white light for a picture or two. Fireballs: seconds. */
  flash(at: Vector3, lumens: number, life: number, radius = 0.05, off?: Vector3, parts = this.caught(life)): void {
    if (this.soft) { lumens = Math.min(lumens, 900 * this.white); life = Math.max(life, 0.45); parts = []; }
    const quick = life < 0.08, list = this.flashes.filter((f) => f.quick === quick), worth = (x: (typeof list)[0]) => (quick ? x.lm * (x.parts[0] ?? 0) : x.age < x.life ? x.lm * (1 - x.age / x.life) : 0), f = list.reduce((a, b) => (worth(b) < worth(a) ? b : a));
    if (quick && !parts.length) return; if (worth(f) > lumens * (quick ? parts[0] || 1 : 1)) return;
    f.lamp.position.copy(at); if (off) f.lamp.position.addScaledVector(off, 0.06);
    f.lamp.radius = radius; f.lm = lumens; f.age = 0; f.life = life; f.filmed = false; f.parts = quick ? parts : [];
    this.sprites.flash.at.copy(f.lamp.position); this.shine();
  }
  /**
   * How much of a flash that lasts so many seconds and begins at any moment each of the next pictures catches. Camcorders are open for all of a field: one
   * catches it, and now and then two share it. Film cameras are closed half of the time and miss some altogether.
   */
  caught(seconds: number): number[] {
    const m = this.g.engine.view.model as { rate?: number; film?: unknown; sensor: { shutter: number } }, rate = m.rate ?? 60, open = Math.min(1, m.sensor.shutter * rate), lasts = seconds * rate, from = this.rnd() * (m.film ? 0.75 : 1), out: number[] = [];
    for (let k = 0; k < from + lasts; k++) out.push(Math.max(0, Math.min(from + lasts, k + open) - Math.max(from, k)) / open);
    return out.some((x) => x > 0) ? out : [];
  }
  private shine(): void {
    let best = 0;
    for (const f of this.flashes) {
      const k = f.quick ? f.parts[0] ?? 0 : f.age < f.life || !f.filmed ? (1 - Math.min(1, f.age / f.life)) ** 2.2 * (1 + 0.15 * Math.sin(f.age * 173)) : 0;
      f.lamp.lm = Math.max(1, f.lm); f.lamp.level = k > 0 ? k : 1e-7;
      if (k * f.lm > best) { best = k * f.lm; this.sprites.flash.at.copy(f.lamp.position); }
      if (k > 0) continue;
      f.lamp.position.y = -500;
    }
    const t = this.flashes[0].lamp.tint; this.sprites.flash.candela.set(t.r, t.g, t.b).multiplyScalar(best / 12.566);
  }

  // ------------------------------------------------------------------------------------------------ how each effect is put together
  private make(kind: Effect, p: Vector3, dir: Vector3, size: number, count?: number, surface?: Surface): void {
    const n = (k: number) => Math.max(1, Math.round((count ?? k)));
    switch (kind) {
      case 'smoke': this.puffs(R.smoke, p, dir, { n: n(7), speed: [0.2, 1.1], spread: 0.7, scale: size, jitter: 0.12 * size }); this.puffs(R.curl, p, dir, { n: Math.ceil(n(7) / 2), speed: [0.3, 1.3], spread: 0.6, scale: size, jitter: 0.1 * size }); break;
      case 'steam': this.puffs(R.steam, p, dir, { n: n(12), speed: [1.2, 3.8], spread: 0.22, scale: size }); break;
      case 'dust': { const c = DUST[surface ?? 'dirt'], low = this.floorUnder(p); this.puffs(R.dust, p, dir, { n: n(9), speed: [0.4, 2.4], spread: 0.9, scale: size * 1.6, color: c, jitter: 0.1 * size, low }); this.puffs(R.dustSlow, p, dir, { n: Math.ceil(n(9) / 2), speed: [0.1, 0.6], spread: 1, scale: size * 1.3, color: c, jitter: 0.2 * size, low }); break; }
      case 'fire': this.flames(p, size, n(4)); this.flash(p, 3000 * size * size, 0.7, 0.12 * size); break;
      case 'embers': this.puffs(R.ember, p, dir, { n: n(18), speed: [0.4, 2.6], spread: 0.6, scale: 0.7 + 0.3 * size, jitter: 0.14 * size }); break;
      case 'sparks': this.puffs(R.spark, p, dir, { n: n(34), speed: [2, 9.5], spread: 0.65, scale: size, floor: true }); this.puffs(R.gunSmoke, p, dir, { n: 2, speed: [0.2, 0.7], spread: 0.6, scale: size }); this.flash(p, 420 * size, 0.03, 0.02, dir); break;
      case 'muzzle': this.muzzle(p, dir, size); break;
      case 'glass': this.glass(p, dir, size, count); break;
      case 'splinters': this.chips('splinter', p, dir, n(12), 3.4, DUST[surface ?? 'wood'], size); this.puffs(R.dust, p, dir, { n: 4, speed: [0.5, 2.4], spread: 0.6, scale: size, color: DUST[surface ?? 'wood'] }); this.puffs(R.grit, p, dir, { n: 14, speed: [1, 6], spread: 0.7, scale: size, color: DUST[surface ?? 'wood'], floor: true }); break;
      case 'blood': this.puffs(R.bloodMist, p, dir, { n: n(4), speed: [0.4, 2.2], spread: 0.45, scale: size }); this.puffs(R.bloodDrop, p, dir, { n: n(4) * 3, speed: [0.8, 4], spread: 0.55, scale: size, floor: true }); this.spatter(p, dir, size); break;
      case 'splash': this.puffs(R.drop, p, dir, { n: n(26), speed: [1.2, 4.2], spread: 0.5, scale: 0.8 + 0.4 * size, floor: true }); this.puffs(R.spray, p, dir, { n: Math.ceil(n(26) / 7), speed: [0.6, 2], spread: 0.5, scale: size }); break;
      case 'exhaust': this.puffs(R.exhaust, p, dir, { n: n(3), speed: [0.8, 2], spread: 0.15, scale: size }); break;
      case 'breath': this.puffs(R.breath, p, dir, { n: n(4), speed: [0.35, 1], spread: 0.2, scale: size }); break;
      case 'leaves': this.chips('leaf', p, dir, n(9), 1.7, null, size); break;
      case 'tyre': this.puffs(R.tyre, p, dir, { n: n(3), speed: [0.3, 1.4], spread: 0.9, scale: size, jitter: 0.06 }); break;
      case 'explosion': this.explosion(p, size, surface); break;
    }
  }

  /** The colour of what is being made just now, if the game wants another than it has. */
  private dye: Dye | null = null;
  /** The way out of a cone: 0 straight along `dir`, 1 half a sphere. */
  private cone(dir: Vector3, spread: number, out: Vector3): Vector3 { const r = this.rnd, a = r() * 6.283, z = 1 - spread * r(), h = Math.sqrt(Math.max(0, 1 - z * z)); e.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize(); s.crossVectors(dir, e); return out.copy(dir).multiplyScalar(z).addScaledVector(e, Math.cos(a) * h).addScaledVector(s, Math.sin(a) * h); }
  private puffs(r: Recipe, p: Vector3, dir: Vector3, o: { n: number; speed: [number, number]; spread: number; scale: number; color?: [number, number, number]; jitter?: number; floor?: boolean; base?: Vector3; dim?: number; low?: number; long?: number }): void {
    const rnd = this.rnd, calm = r.wind && r.life[1] > 1.5 ? this.windy(p) : 1, j = o.jitter ?? 0, floor = o.low ?? (o.floor ? this.floorUnder(p) : -1e4), b = o.base;
    for (let i = 0; i < o.n && !this.sprites.full; i++) { const d = this.cone(dir, o.spread, u), k = o.speed[0] + (o.speed[1] - o.speed[0]) * rnd() ** 1.6; this.sprites.add(r, p.x + (rnd() - 0.5) * 2 * j, p.y + (rnd() - 0.5) * 2 * j, p.z + (rnd() - 0.5) * 2 * j, d.x * k + (b?.x ?? 0), d.y * k + (b?.y ?? 0), d.z * k + (b?.z ?? 0), o.scale, rnd, floor, o.dim ?? 1, this.dye ?? o.color, calm, o.long); }
  }
  /** Wind reaches a place only if nothing stands in front of it or right behind it: smoke must not drift through walls. */
  private windy(p: Vector3): number { if (this.indoors) return 0.12; const l = this.wind.length(); if (l < 0.05) return 1; const d = v.copy(this.wind).multiplyScalar(1 / l), o = { people: false, vehicles: 'block' } as const; return this.g.world.ray(p, d, 3.5, o) || this.g.world.ray(p, d.negate(), 2.5, o) ? 0.12 : 1; }
  private floorUnder(p: Vector3): number { const h = this.g.world.ray(v.set(p.x, p.y + 0.08, p.z), DOWN, 30, { people: false, vehicles: 'block' }); return h ? h.point.y : -1e4; }
  private chips(k: BitKind, p: Vector3, dir: Vector3, n: number, speed: number, color: [number, number, number] | null, size = 1): void {
    const r = this.rnd, c = new Color();
    for (let i = 0; i < n; i++) {
      const d = this.cone(dir, 0.75, new Vector3()).multiplyScalar(speed * (0.3 + r())), a = 0.5 + r(), z = k === 'splinter' ? new Vector3(0.0045 * a, 0.003 * a, 0.04 * (0.4 + 1.6 * r())).multiplyScalar(size) : k === 'leaf' ? new Vector3(1, 1, 1).multiplyScalar(0.045 * a * size) : new Vector3(1, 1, 1).multiplyScalar(size * a);
      if (k === 'leaf') c.setRGB(0.2 + 0.16 * r(), 0.09 + 0.08 * r(), 0.025); else c.setRGB(...(color ?? [0.4, 0.4, 0.4])).multiplyScalar(0.7 + 0.6 * r());
      this.bits.add(k, k === 'leaf' ? new Vector3(p.x + (r() - 0.5) * 0.9 * size, p.y + r() * 0.3, p.z + (r() - 0.5) * 0.9 * size) : p, d, z, r, { color: c.clone(), bounce: k === 'chunk' ? 0.3 : 0.2 });
    }
  }
  private flames(p: Vector3, size: number, n: number, base?: Vector3): void {
    const r = this.rnd;
    for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.17 * size, near = 1 - d / (0.24 * size), big = r() < 0.55; this.sprites.add(big ? R.flame : R.tongue, p.x + Math.cos(a) * d, p.y + 0.02, p.z + Math.sin(a) * d, (base?.x ?? 0) * 0.5, 0.05, (base?.z ?? 0) * 0.5, size * (0.6 + 0.5 * near), r); }
  }
  /** Flash, sparks and smoke at the end of a barrel. `smoke` apart from the flash: shotguns and revolvers smoke, rifles hardly. */
  muzzle(p: Vector3, dir: Vector3, size: number, smoke = size, light: readonly [number, number] = [38000 * size, 2.5 + size]): void {
    const r = this.rnd, big = r() < 0.25 ? 1.3 : 0.6 + 0.45 * r(), parts = this.caught(light[1] / 1000); // no two flashes are alike, and many are small
    if (parts.length && this.soft && this.g.time - this.flamed < 0.6) this.flash(p, light[0], 0.45, 0.045 * Math.sqrt(size), dir); else if (parts.length) {
      this.flamed = this.g.time; if (this.soft) size *= 0.6; this.puffs(R.flash, p, dir, { n: 2, speed: [0, 0.5], spread: 0.1, scale: size * big * 0.8, jitter: 0.012 });
      for (let i = 1; i < 2 + 2 * big; i++) this.puffs(R.jet, w.copy(p).addScaledVector(dir, 0.045 * i * size * (0.7 + 0.6 * r())).clone(), dir, { n: 1, speed: [2, 5], spread: 0.1, scale: size * big * (1.1 - 0.22 * i) });
      this.puffs(R.grain, p, dir, { n: 3 + Math.floor(9 * size * r()), speed: [8, 34], spread: 0.14, scale: 0.8 });
      this.flash(p, (light[0] * big * 1000) / (60 * light[1]), light[1] / 1000, 0.045 * Math.sqrt(size), dir, parts);
    }
    if (smoke > 0) this.puffs(R.gunSmoke, p, dir, { n: Math.max(1, Math.round(3 * smoke)), speed: [0.8, 6], spread: 0.16, scale: 0.8 + 0.4 * smoke, dim: Math.min(1.3, 0.4 + 0.6 * smoke) });
    // Some of it stays under a roof: after a few shots the beam of a torch shows in it.
    if (smoke > 0 && this.indoors && this.hung <= 0) { this.hung = 0.3; this.puffs(R.haze, w.copy(p).addScaledVector(dir, 0.5 + 0.7 * r()).clone(), dir, { n: 1, speed: [0.3, 1.1], spread: 0.5, scale: 0.8 + 0.35 * Math.min(2, smoke) }); }
  }
  /** Seconds until the next shot may leave haze behind: long bursts must not fill the room with sprites. */
  private hung = 0;
  private glass(p: Vector3, dir: Vector3, size: number, count?: number): void {
    const r = this.rnd, n = Math.round(count ?? 70 * size), area = 0.36 * size, floor = this.floorUnder(w.copy(p).addScaledVector(dir, 0.15));
    const across = new Vector3().crossVectors(UP, dir).normalize(); if (across.lengthSq() < 0.1) across.set(1, 0, 0); const tall = new Vector3().crossVectors(dir, across);
    for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * area, big = r() ** 3, k = (0.009 + 0.095 * big * Math.min(1.4, size + 0.3)), at = new Vector3().copy(p).addScaledVector(across, Math.cos(a) * d).addScaledVector(tall, Math.sin(a) * d), out = Math.max(0, 1 - d / area); this.bits.add('shard', at, this.cone(dir, 0.6, new Vector3()).multiplyScalar(0.25 + out * 3.6 * r()).addScaledVector(across, Math.cos(a) * 0.5), new Vector3(k, k * (0.6 + 0.8 * r()), 0.0045), r, { bounce: 0.24, spin: 14, floor: floor, guess: Math.abs(dir.y) < 0.5, surface: 'concrete' }); }
    this.puffs(R.glint, p, dir, { n: Math.round(n * 0.7), speed: [0.4, 5], spread: 0.8, scale: 1, jitter: area * 0.6, floor: true });
    this.puffs(R.dustSlow, p, dir, { n: 2, speed: [0.2, 0.8], spread: 0.6, scale: 0.7 * size + 0.2, color: DUST.glass, dim: 0.6 });
  }
  /** A few stains on what stands or lies behind: restrained, most of it stays unseen. */
  private spatter(p: Vector3, dir: Vector3, size: number): void {
    const r = this.rnd;
    for (let i = 0; i < 2; i++) { const d = i ? this.cone(DOWN, 0.25, new Vector3()) : this.cone(w.copy(dir).negate().clone(), 0.2, new Vector3()), h = this.g.world.ray(p, d, i ? 2.4 : 1.6, { people: false }); if (h && r() < (i ? 0.8 : 0.65)) this.marks.add('blood', h.point, h.normal, r, { size: (i ? 0.2 : 0.3) * (0.6 + 0.6 * r()) * Math.min(1.4, size), surface: h.surface, on: h.vehicle?.object ?? null }); }
  }
  private explosion(p: Vector3, size: number, surface?: Surface): void {
    const g = this.g, r = this.rnd, ground = g.world.ray(v.set(p.x, p.y + 0.3, p.z), DOWN, 2.5 * size + 0.5, { people: false, vehicles: 'block' }), f = surface ?? ground?.surface ?? 'concrete', dust = DUST[f], y = ground ? Math.max(p.y, ground.point.y + 0.35 * size) : p.y, c = new Vector3(p.x, y, p.z), away = nearestEye(g, c).far, low = ground ? ground.point.y : -1e4;
    this.flash(c, 5e6 * size ** 2, 0.05, 0.25 * size); this.flash(w.copy(c).addScaledVector(UP, 0.4 * size).clone(), 9e5 * size ** 2, 0.42 + 0.12 * size, 0.55 * size);
    this.puffs(R.flash, c, UP, { n: 3, speed: [0, 1], spread: 1, scale: 11 * size, jitter: 0.2 * size });
    for (let i = 0; i < 3; i++) this.puffs(R.blast, w.set(c.x + (r() - 0.5) * 0.7 * size, c.y + 0.25 * size, c.z + (r() - 0.5) * 0.7 * size).clone(), UP, { n: 1, speed: [0.4, 1.4], spread: 0.6, scale: size * (0.62 + 0.3 * r()) });
    this.puffs(R.fireball, c, UP, { n: 7, speed: [1.5, 6], spread: 1.2, scale: 0.8 * size, jitter: 0.25 * size });
    this.puffs(R.spark, c, UP, { n: 46, speed: [5, 24], spread: 1.05, scale: 1.5, floor: true });
    this.puffs(R.grit, c, UP, { n: 90, speed: [3, 17], spread: 0.95, scale: 1.8 + 0.4 * size, color: dust, floor: true });
    this.chips('chunk', c, UP, 26, 7.5 * Math.sqrt(size), dust, 0.03 * Math.sqrt(size));
    if (ground) {
      for (let i = 0; i < 18; i++) { const a = (i + r()) * 0.349; w.set(Math.cos(a), 0.09, Math.sin(a)); this.puffs(R.dust, v.set(p.x, ground.point.y + 0.12 * size, p.z).clone(), w.clone(), { n: 1, speed: [6 * size, 11 * size], spread: 0.05, scale: size * 3.4, color: dust, low }); }
      this.puffs(R.dust, v.set(p.x, ground.point.y + 0.2, p.z).clone(), UP, { n: 9, speed: [4, 12], spread: 0.22, scale: size * 2.6, color: dust, low });
      this.marks.add('scorch', ground.point, ground.normal, r, { size: 1.9 * size, surface: ground.surface });
    }
    // The smoke comes out of the fire when it dies, and stays.
    g.after(0.16, () => { this.puffs(R.soot, w.copy(c).addScaledVector(UP, 0.5 * size).clone(), UP, { n: 9, speed: [0.8, 3.6], spread: 0.8, scale: 1.15 * size, jitter: 0.5 * size, dim: 1.2, low, long: 1.5 }); this.puffs(R.smoke, w.copy(c).addScaledVector(UP, 0.3 * size).clone(), UP, { n: 10, speed: [0.5, 3], spread: 1, scale: 1.7 * size, color: [0.24, 0.225, 0.21], jitter: 0.6 * size, dim: 1.2, low, long: 1.7 }); this.puffs(R.dustSlow, w.copy(c).clone(), UP, { n: 12, speed: [0.3, 2], spread: 1.1, scale: 3 * size, color: dust, jitter: 0.8 * size, dim: 1.6, low, long: 1.6 }); });
    // It shakes every picture and every pad as hard as that one is near, once the sound has got there. Who is filmed together with others feels it where he stands.
    const all = playersOf(g), cams = lensesOf(g), feel = (at: Vector3, cam: { shake(k: number): void } | null, who: unknown): void => { const far = at.distanceTo(c), shock = Math.min(4, (7 * size) / (far + 1.2)), late = Math.min(1.2, far / 343); if (shock > 0.04) g.after(late, () => { cam?.shake(shock); if (who !== null) handsOf(g, who).rumble({ strong: Math.min(1, shock * 0.5), weak: Math.min(1, shock * 0.35), seconds: 0.2 + 0.12 * Math.min(3, shock) }); }); };
    if (all.length > cams.length) { feel(cams[0]!.position, cams[0]!, null); for (const p of all) feel(p.position, null, p); } else cams.forEach((cam, i) => feel(cam.position, cam, all[i]));
    this.sound(away > 90 ? 'explosion_far' : 'explosion_close', c, { gain: Math.min(2, 0.8 + 0.3 * size), far: 900 }); if (away < 60) this.sound('explosion_debris', c, { gain: 0.6 });
  }

  /** A glowing bullet on its way: from `p` along `dir` for `far` metres. */
  tracer(p: Vector3, dir: Vector3, far: number): void { this.sprites.add(R.tracer, p.x, p.y, p.z, dir.x * 800, dir.y * 800, dir.z * 800, 1, this.rnd, -1e4, 1, undefined, 1, Math.min(far, 900) / 80); }
  /** What still curls out of a hot barrel. */
  wisp(p: Vector3, dim: number): void { this.puffs(R.gunSmoke, p, UP, { n: 1, speed: [0.1, 0.35], spread: 0.3, scale: 0.62, dim }); }
  /** One breath of a fire extinguisher. */
  powder(p: Vector3, dir: Vector3): void { this.puffs(R.powder, p, dir, { n: 1, speed: [6.5, 10], spread: 0.035, scale: 1 }); }
  /** Puts out burning streams along a line, as far as no wall is between. On a copy that is told what happens a fire only gets small: when it is out is decided elsewhere. */
  douse(p: Vector3, dir: Vector3, dt: number): void {
    const told = follows(this.g); for (const st of this.streams) {
      if (st.kind !== 'fire' || st.stopped) continue; const d = v.copy(st.at).sub(p), far = d.length(), t = d.dot(dir), short = 0.6 + 0.4 * st.size; if (t < 0 || t > 5 || d.addScaledVector(dir, -t).length() > 0.8 + st.size * 0.5) continue;
      if (far > short && this.g.world.ray(p, v.copy(st.at).sub(p), far - short, { people: false, vehicles: 'block' })) continue; if (this.walled(st, p, short)) continue;
      st.rate = Math.max(told ? 0.02 : 0, st.rate - (dt * 0.55) / Math.max(0.6, st.size)); st.choked = Math.min(1, st.choked + dt * 2.4); if (this.rnd() < dt * 9) this.puffs(R.steam, st.at, UP, { n: 1, speed: [0.8, 2], spread: 0.4, scale: 1 + st.size }); if (st.rate <= 0) { st.handle!.stop(0.6); this.g.log('a fire is out'); }
    }
  }
  /** Is a wall right before that fire, on the side of whoever sprays from `p`? Powder gets into a barrel over its rim, and what the fire itself is in or on is no wall: seen from the fire that is met from within. */
  private walled(st: Stream, p: Vector3, reach: number): boolean {
    const W = this.g.world as World; for (const up of [0.05, 0.5 + 0.4 * st.size]) { w.copy(st.at).y += up; const h = W.ray(w, v.copy(p).sub(w), Math.min(reach, v.length()), { people: false, vehicles: 'block' }); if (!h || W.back) return false; } return true;
  }
  /** Throws an empty cartridge out of a gun. */
  casing(p: Vector3, vel: Vector3, o: { diameter: number; length: number; shell?: boolean; along?: Vector3 }): void { const f = o.along ? q.setFromUnitVectors(UP, v.copy(o.along).normalize()).clone() : undefined; this.bits.add(o.shell ? 'shell' : 'case', p, vel, new Vector3(o.diameter, o.length, o.diameter), this.rnd, { bounce: o.shell ? 0.32 : 0.46, spin: 34, facing: f }); }
  private landed(k: BitKind, at: Vector3, surface: Surface, speed: number): void {
    if (k !== 'case' && k !== 'shell' && k !== 'shard') return;
    if (this.g.time - this.lastCase < (k === 'shard' ? 0.05 : 0.03)) return;
    this.lastCase = this.g.time;
    const hard = surface === 'concrete' || surface === 'asphalt' || surface === 'tile' || surface === 'metal' || surface === 'wood' || surface === 'gravel';
    if (k === 'shard') { if (speed > 1.5 && this.rnd() < 0.3) this.sound('step_glass', at, { gain: 0.25 }); } else if (hard) this.sound('gun_casing', at, { gain: k === 'shell' ? 0.6 : 0.8 }); else this.contact('drop', surface, at, 0.15);
  }

  // ------------------------------------------------------------------------------------------------ other parts, which may be missing
  /** Plays a library sound if there is one of that name; effects must never stop a game. */
  sound(id: string, at: Vector3 | Object3D, o: { gain?: number; loop?: boolean; far?: number; rate?: number } = {}): any { const a = (this.g as any).assets; if (!a.source.items[id] || !a.has(id)) return null; try { return this.g.sound.play(id, { at: at as any, ...o }); } catch { return null; } }
  contact(kind: 'step' | 'hit' | 'scrape' | 'drop', surface: Surface, at: Vector3, strength = 1): void { try { this.g.sound.contact(kind, surface, at, strength); } catch { /* no sound part yet */ } }
  private point(at: Place, where: string): Vector3 { if (!at || (!Array.isArray(at) && !(at as unknown as Object3D).isObject3D && typeof (at as Vector3).x !== 'number')) fail(where, `the place is ${at === undefined ? 'missing' : 'not a place'}`, 'pass a Vector3 or [x, y, z].'); const p = this.g.world.point(at); if (!Number.isFinite(p.x + p.y + p.z)) fail(where, `the place is ${p.toArray().join(', ')}`, 'a calculation before this call produced a broken number.'); return p; }
  private where(on: Object3D | Vector3, out: Vector3): Vector3 { if (!(on as Object3D).isObject3D) return out.copy(on as Vector3); (on as Object3D).updateWorldMatrix(true, false); return out.setFromMatrixPosition((on as Object3D).matrixWorld); }

  // ------------------------------------------------------------------------------------------------ time
  step(dt: number): void {
    const g = this.g, sky = g.sky, a = (sky.wind.heading * Math.PI) / 180, eye = this.mine.position, eyes = eyesOf(g);
    this.gust += dt; const blow = sky.wind.speed * (0.8 + 0.35 * Math.sin(this.gust * 0.7) + 0.2 * Math.sin(this.gust * 1.9 + 1));
    this.wind.set(Math.sin(a) * blow, 0, -Math.cos(a) * blow);
    // Under a roof the air stands still.
    if (this.ticks++ % 20 === 0) this.indoors = eyes.some((e) => g.world.ray(e.position, UP, 30, { people: false, vehicles: 'block' }));
    const wx = this.wind.x, wz = this.wind.z;
    for (const f of this.flashes) f.age += dt; this.hung -= dt;
    this.shine();
    this.distant.clear(); for (const st of this.streams) this.flow(st, dt, eyes); this.distant.show();
    if (this.streams.some((x) => x.stopped && x.heat <= 0.01)) this.streams = this.streams.filter((x) => { const gone = x.stopped && x.heat <= 0.01; if (gone) x.lamp?.removeFromParent(); return !gone; });
    this.sprites.step(dt, g.time, wx, wz);
    this.bits.step(dt, wx, wz);
    const snow = !!(sky as any).snowing;
    if (this.lens > 0 && !this.glassy) { this.glassy = new LensDrops(g.engine.view); this.hold.add(this.glassy.mesh); }
    this.glassy?.step(dt, Math.min(1, this.lens), this.rnd);
    this.weather.step(dt, sky.falling, snow, this.wind.x, this.wind.z, eye);
    if (this.weather.amount > 0.05) this.wet(dt, snow, eye, this.weather);
    if (g.engine.panes?.length > 1) for (const { view, eye: e } of looksOf(g)) if (view !== g.engine.view) {
      const o = this.other(view); if (this.lens > 0 && !o.glassy) { o.glassy = new LensDrops(view); this.hold.add(o.glassy.mesh); } o.glassy?.step(dt, Math.min(1, this.lens), this.rnd);
      o.weather.step(dt, sky.falling, snow, this.wind.x, this.wind.z, e.position); if (o.weather.amount > 0.05) this.wet(dt, snow, e.position, o.weather, false);
    }
  }
  private indoors = false;
  /** The camera of the first picture that is taken here. In a round with others that need not be the first player's. */
  private get mine(): Cam { const { view } = this.g.engine; for (const l of looksOf(this.g)) if (l.view === view) return l.cam; return this.g.cam as unknown as Cam; }

  private wet(dt: number, snow: boolean, eye: Vector3, weather: Falling, first = true): void {
    const r = this.rnd, eaves = weather.eaves;
    if (!snow && eaves.length) { this.drips += dt * Math.min(60, eaves.length * 2.4) * weather.amount; while (this.drips > 1) { this.drips--; const p = eaves[Math.floor(r() * eaves.length)]; this.sprites.add(R.drip, p.x + (r() - 0.5) * 0.5, p.y, p.z + (r() - 0.5) * 0.5, 0, 0, 0, 1, r, p.y - 6); } }
    // The breath of whoever carries a camera.
    if (snow && first) { const all = playersOf(this.g); lensesOf(this.g).forEach((cam, i) => {
      const p = all[i] ?? this.g.player; if (p.vehicle !== null || (this.breathing[i] = (this.breathing[i] ?? 0) - dt) > 0 || !(cam as any).holder?.body) return; this.breathing[i] = 2.6 + r() * 1.4 - 1.2 * Math.min(1, p.speed / 4);
      const d = v.set(0, -0.25, -1).applyQuaternion(cam.quaternion); this.puffs(R.breath, w.copy(cam.position).addScaledVector(d, 0.3).addScaledVector(UP, -0.12).clone(), d.clone(), { n: 3, speed: [0.4, 1], spread: 0.15, scale: 0.9 }); }); }
  }

  private distant = new FarFires();
  private flow(st: Stream, dt: number, eyes: readonly { position: Vector3 }[]): void {
    const r = this.rnd, p = this.where(st.on, st.at), size = st.size; let d2 = Infinity, out = 0; for (const e of eyes) { const q = p.distanceToSquared(e.position); d2 = Math.min(d2, q); out = Math.max(out, q); }
    if (!st.stopped && (st.on as Object3D).isObject3D) { const here = this.within(st.on as Object3D); if (st.there ? !here : !(st.on as Object3D).parent) st.handle!.stop(); st.there ||= here; } // gone with what it hung on
    st.time += dt; st.heat += ((st.stopped ? 0 : Math.min(1.5, st.rate)) - st.heat) * Math.min(1, dt * (st.stopped ? 2.4 : 1.8));
    move.subVectors(p, st.last); vel.copy(move).divideScalar(dt);
    const far = d2 > 150 * 150; if (vel.lengthSq() > 40000) { vel.set(0, 0, 0); st.last.copy(p); move.set(0, 0, 0); }
    if (st.lamp) {
      // Fire is never still: the light breathes slowly, flutters quickly, and wanders.
      const t = st.time, k = 0.74 + 0.16 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1) + 0.12 * Math.sin(t * 23.7 + Math.sin(t * 5)) * Math.sin(t * 7.3) + 0.1 * Math.sin(t * 1.9);
      st.choked = Math.max(0, st.choked - dt * 0.4);
      st.lamp.level = Math.max(1e-7, st.heat * k * (1 - 0.93 * st.choked)); st.lamp.position.set(p.x + size * 0.07 * Math.sin(t * 7.7), p.y + size * (0.42 + 0.06 * Math.sin(t * 11)), p.z + size * 0.07 * Math.sin(t * 8.9 + 2)); if (out > 90 * 90) this.distant.add(p, size, st.lamp.level);
    }
    if (!st.stopped && !far && st.rate > 0) {
      st.debt += dt * st.per * st.rate * (d2 > 3600 ? 0.5 : 1);
      const n = Math.min(24, Math.floor(st.debt)); st.debt = Math.min(24, st.debt - n); // what there was no time for is not made up for ever after
      if ((st.on as Object3D).isObject3D && st.kind !== 'fire' && st.kind !== 'smoke' && st.kind !== 'embers' && st.kind !== 'tyre') heading.set(0, 0, 1).transformDirection((st.on as Object3D).matrixWorld); else heading.copy(UP);
      this.dye = st.dye; for (let i = 0; i < n; i++) this.drip(st, spot.copy(st.last).addScaledVector(move, (i + r()) / n), heading, vel); this.dye = null;
    }
    st.last.copy(p);
  }
  private within(o: Object3D): boolean { let x = o; while (x.parent) x = x.parent; return x === this.g.scene; }
  /** One portion of a stream. */
  private drip(st: Stream, p: Vector3, dir: Vector3, vel: Vector3): void {
    const r = this.rnd, z = st.size; base.copy(vel).multiplyScalar(0.55);
    const one = (x: Recipe, slow: number, fast: number, spread: number, scale: number, jitter = 0, low?: number, color?: [number, number, number]) => this.puffs(x, p, dir, { n: 1, speed: [slow, fast], spread, scale, base, jitter, low, color });
    const fly = (x: Recipe, spread: number, slow: number, fast: number, scale: number) => { this.cone(dir, spread, toss).multiplyScalar(slow + (fast - slow) * r()).add(base); this.sprites.add(x, p.x, p.y, p.z, toss.x, toss.y, toss.z, scale, r, this.floorOf(st, p)); };
    switch (st.kind) {
      case 'fire': this.flames(p, z * (1 - 0.7 * st.choked), 1, vel); if (r() < 0.4) this.puffs(R.ember, over.set(p.x, p.y + 0.25 * z, p.z), UP, { n: 1, speed: [0.5, 2.2], spread: 0.4, scale: 0.8 + 0.2 * z, jitter: 0.14 * z }); if (r() < 0.22) this.puffs(R.soot, over.set(p.x, p.y + 0.75 * z, p.z), UP, { n: 1, speed: [0.5, 1.2], spread: 0.2, scale: 0.75 * z, jitter: 0.1 * z, dim: z > 1.6 ? 1 : 0.35 }); break;
      case 'smoke': one(r() < 0.6 ? R.smoke : R.curl, 0.5, 1.2, 0.14, z, 0.06 * z); break;
      case 'steam': one(R.steam, 1.4, 3.4, 0.1, z); break;
      case 'dust': { const c = DUST[this.floorKind(st, p)]; one(R.dust, 0.4, 1.4, 0.9, z * 2, 0.1 * z, undefined, c); if (r() < 0.4) one(R.dustSlow, 0.1, 0.5, 1, z * 1.8, 0, undefined, c); break; }
      case 'embers': one(R.ember, 0.4, 2.2, 0.4, 0.8 + 0.2 * z, 0.12 * z); break;
      case 'sparks': fly(R.spark, 0.3, 2, 9, z); if (r() < 0.06) this.flash(p, 380 * z, 0.03, 0.02, dir); break;
      case 'exhaust': one(R.exhaust, 0.7, 1.7, 0.06, z); break;
      case 'tyre': base.copy(vel).multiplyScalar(0.22); one(R.tyre, 0.3, 1.5, 0.9, z, 0.07, this.floorOf(st, p)); break;
      case 'splash': fly(R.drop, 0.4, 1, 4, 0.8 + 0.4 * z); if (r() < 0.12) one(R.spray, 0.5, 1.8, 0.4, z); break;
      default: this.make(st.kind, over.copy(p), dir, z, st.kind === 'explosion' || st.kind === 'muzzle' ? undefined : 2);
    }
  }
  private kinds = new WeakMap<Stream, Surface>();
  private floorOf(st: Stream, p: Vector3): number { if (Math.hypot(p.x - st.floorAt.x, p.z - st.floorAt.z) > 0.8 || Math.abs(p.y - st.floorAt.y) > 0.8) { const h = this.g.world.ray(v.set(p.x, p.y + 0.08, p.z), DOWN, 30, { people: false, vehicles: 'block' }); st.floor = h ? h.point.y : -1e4; this.kinds.set(st, h?.surface ?? 'dirt'); st.floorAt.copy(p); } return st.floor; }
  private floorKind(st: Stream, p: Vector3): Surface { this.floorOf(st, p); return this.kinds.get(st) ?? 'dirt'; }

  /** Once per picture, after the camera has moved: hands everything to the card. */
  frame(dt: number): void {
    for (const f of this.flashes) if (f.quick && f.parts.length) { if (f.filmed) { f.parts.shift(); f.filmed = f.parts.length > 0; } else f.filmed = true; }
    this.shine();
    const { view } = this.g.engine, early = this.pictures < 6; this.sprites.mesh.visible = this.sprites.n > 0 || early; this.bits.frame(early); this.marks.frame(view.index, early);
    if (!(this.g.engine.panes?.length > 1)) this.lay(view, this.mine, dt, this.weather, this.glassy, undefined); else for (const w of [this.weather, ...[...this.others.values()].map((o) => o.weather)]) { w.drops.visible = w.amount > 0; w.splashes.visible = w.amount > 0; }
    if (early) { this.weather.drops.visible = this.weather.splashes.visible = true; } // so that the first shower does not stutter
    for (const f of this.flashes) if (f.age > 0) f.filmed = true;
    this.pictures++;
  }
  /** Lays out for one lens what is made for whoever looks through it: puffs from far to near, rain round him, drops on the glass. */
  private lay(view: View, cam: Cam, dt: number, weather: Falling, glassy: LensDrops | null, puffs: Passing | undefined): void {
    const { position, quaternion, sees } = cam, fovY = 2 * Math.atan(sees.y), lines = view.lighting.height / view.overscan, shutter = view.model.sensor.shutter;
    const open = view.settings?.exposure ?? 1; this.open = Math.max(open, this.open * Math.exp(-dt / 8)); // of several the one that is open widest: what is not too bright for that camera is not for the others
    this.sprites.daylight = Math.min(9, Math.max(1, 1 / (760 * open))); this.sprites.most = this.soft ? 0.7 * this.white : Infinity;
    if (this.sprites.mesh.visible) this.sprites.frame(position, quaternion, fovY, lines, shutter, dt, puffs);
    glassy?.frame(view, position, quaternion, sees, Math.tan((cam.fov * Math.PI) / 360) * 0.75);
    weather.frame(position, quaternion, fovY, lines, shutter, dt, this.g.time, this.sprites.flash, this.shelter(position, weather));
  }
  /** Before each camera of a divided screen draws. What it does not see hangs before the lenses of the others. */
  through(view: View, _eye: unknown, dt: number): void { const l = looksOf(this.g).find((x) => x.view === view), o = view === this.g.engine.view ? null : this.other(view); if (!l) return; this.lay(view, l.cam, dt, o?.weather ?? this.weather, o ? o.glassy : this.glassy, o?.puffs); for (const m of [o?.glassy ?? this.glassy]) m?.mesh.updateMatrixWorld(true); }
  /** The drops on the glass of other lenses, and the rain that falls round them. A second picture in the corner has none of its own: it sees that of the main camera. */
  unseen(view: View): Object3D[] { const all: (Object3D | undefined)[] = view === this.g.engine.view ? [] : [this.glassy?.mesh]; if (this.others.has(view)) all.push(this.weather.drops, this.weather.splashes); for (const [v2, o] of this.others) if (v2 !== view) all.push(o.weather.drops, o.weather.splashes, o.glassy?.mesh); return all.filter((x): x is Object3D => !!x); }
  /** The car around a camera that rides in one: no rain falls in there. */
  private shelter(eye: Vector3, weather: Falling): { axis: Vector3; half: Vector3 } | null {
    if (weather.amount <= 0) return null; const car = playersOf(this.g).map((p) => p.vehicle).find((c) => c && c.position.distanceToSquared(eye) <= 9); if (!car) return null;
    const a = (car.heading * Math.PI) / 180;
    return { axis: new Vector3(Math.sin(a), 0, -Math.cos(a)), half: new Vector3(2.1, 0.75, 0.95) };
  }
  end(): void { this.hold.removeFromParent(); this.sprites.clear(); this.streams.length = 0; this.distant.end(); }
}
