import { Mesh, MeshStandardNodeMaterial, type Object3D, PlaneGeometry, type Quaternion, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game, Playing } from '../../contract.ts';
import { fail } from '../../core/errors.ts';
import type { Random } from '../../core/random.ts';
import { camOf, eyesOf, handsOf, playersOf } from '../../core/seats.ts';
import { clamp, smooth } from './noise.ts';
import type { Palette } from './palette.ts';

/** How a plant gives way to a body that pushes through it. */
export interface Soft {
  /** 1 gives way like a sapling, 0.3 like a hedge, 0.1 only trembles. */
  give: number;
  /** Metres high, and from its middle to its outer leaves, at scale 1. */
  high: number; wide: number;
  sound: 'leaves' | 'twigs' | 'grass';
}
interface Stood { kind: number; x: number; y: number; z: number; size: number }
interface Walker { x: number; y: number; z: number; vx: number; vz: number; speed: number; rest: number; seen: number; /** Plants, and how deep he was in them a step ago. */ touching: Map<number, number> }

const CELL = 2, MOST = 8, HEARD = 40;
/** Metres round a body in which plants bend away. */
export const REACH = 0.6;
/** Share of the speed that is left in thick brush. */
export const HELD = 0.7;
/** How strongly a plant holds whoever walks through it: high grass a little, a sapling or a bush fully. */
export const holds = (s: Soft, size: number): number => (s.sound === 'grass' ? 0.16 : 0.75) * smooth(0.35, 1.1, s.high * size) * Math.min(1, s.give * 1.6);
/** What a velocity has to be multiplied with in every step so that a walker who always speeds up again (`grip` 1/s) ends at `share` of his pace. */
export const brake = (share: number, dt: number, grip = 11): number => { const k = 1 - Math.exp(-dt * grip); return clamp((1 - k / Math.max(0.05, share)) / (1 - k), 0, 1); };

/**
 * Undergrowth that answers whoever pushes through it. The graphics card keeps a spring for every soft plant, so all of them bend and
 * swing back by themselves. The processor only looks up the few plants round each body: they rustle, hold the player back, and slap
 * the lens of whoever runs.
 */
export class Brush {
  /** Of the last step, for the graphics card: place and reach, then velocity, of up to eight bodies; and the lens of a player on foot. */
  readonly bodies = new Float32Array(MOST * 8);
  count = 0;
  readonly lens = new Vector3(0, -1e6, 0);
  /** Seconds the springs still have to be reckoned. */
  awake = 0;
  /** How thick the brush is round each player on foot: 0 on a trail .. 1. */
  private readonly thick = new WeakMap<object, number>();
  private g: Game; private rng: Random; private soft: readonly (Soft | undefined)[];
  private x: Float32Array; private y: Float32Array; private z: Float32Array; private size: Float32Array; private kind: Uint16Array;
  private x0 = 0; private z0 = 0; private nx = 1; private nz = 1; private start: Uint32Array; private list: Uint32Array;
  private known = new WeakMap<object, Walker>(); private tick = 0; private slapped = -9; private slap: Slap | null = null; private rustles: { sound: Playing; left: number }[] = [];

  /** `stands`: the soft plants, in the order in which the graphics card has them. */
  constructor(g: Game, soft: readonly (Soft | undefined)[], stands: readonly Stood[]) {
    this.g = g; this.soft = soft; this.rng = g.rng.fork('brush'); const n = stands.length;
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n); this.size = new Float32Array(n); this.kind = new Uint16Array(n);
    let x1 = -Infinity, z1 = -Infinity; this.x0 = this.z0 = Infinity;
    stands.forEach((s, i) => { this.x[i] = s.x; this.y[i] = s.y; this.z[i] = s.z; this.size[i] = s.size; this.kind[i] = s.kind; this.x0 = Math.min(this.x0, s.x); this.z0 = Math.min(this.z0, s.z); x1 = Math.max(x1, s.x); z1 = Math.max(z1, s.z); });
    if (n) { this.nx = Math.floor((x1 - this.x0) / CELL) + 1; this.nz = Math.floor((z1 - this.z0) / CELL) + 1; }
    // Counting sort into cells: where each begins, then who is in it.
    this.start = new Uint32Array(this.nx * this.nz + 1); this.list = new Uint32Array(n); const cell = (i: number) => Math.floor((this.z[i] - this.z0) / CELL) * this.nx + Math.floor((this.x[i] - this.x0) / CELL);
    for (let i = 0; i < n; i++) this.start[cell(i) + 1]++; for (let c = 0; c < this.nx * this.nz; c++) this.start[c + 1] += this.start[c];
    const at = this.start.slice(); for (let i = 0; i < n; i++) this.list[at[cell(i)]++] = i;
  }
  /** A plant that is gone has size 0. */
  resize(plant: number, size: number): void { if (plant < this.size.length) this.size[plant] = size; }
  /**
   * Calls `fn` for every soft plant whose leaves reach within `r` of a place, with how deep it is in them. Where a wood meets a yard or a meadow its own
   * ground goes down under that, and its plants with it: what does not come up to the feet of whoever stands at `y` is not there for him.
   */
  round(x: number, y: number, z: number, r: number, fn: (plant: number, deep: number) => void): void {
    const far = r + 1.4, i0 = Math.max(0, Math.floor((x - far - this.x0) / CELL)), i1 = Math.min(this.nx - 1, Math.floor((x + far - this.x0) / CELL)), j0 = Math.max(0, Math.floor((z - far - this.z0) / CELL)), j1 = Math.min(this.nz - 1, Math.floor((z + far - this.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let k = this.start[j * this.nx + i]; k < this.start[j * this.nx + i + 1]; k++) {
      const p = this.list[k]; if (!this.size[p]) continue; const s = this.soft[this.kind[p]]!, deep = r + s.wide * this.size[p] * 0.5 - Math.hypot(this.x[p] - x, this.z[p] - z);
      if (deep > 0 && Math.abs(this.y[p] - y) < 2 && this.y[p] + s.high * this.size[p] > y) fn(p, deep);
    }
  }
  /** What the twig that crosses the picture looks like. */
  face(p: Palette, id: string, home: Object3D): void { this.slap ??= new Slap(p, id, home); }

  step(dt: number, wild: number): void {
    this.count = 0; this.awake = Math.max(0, this.awake - dt); this.lens.y = -1e6; this.tick++;
    const g = this.g, all = playersOf(g) as readonly any[]; if (!(wild > 0)) { for (const p of all) this.thick.delete(p); return; }
    const made = (g as any).made as Map<string, any> | undefined, eyes = eyesOf(g), walk = all.filter((p) => !p.vehicle && p.person !== undefined), near: { who: any; d: number }[] = [];
    for (const on of walk) { near.push({ who: on, d: -1 }); const eye = camOf(g, on).position; if (on.head.distanceTo(eye) < 0.8) this.lens.copy(eye); }
    for (const p of made?.get('people')?.all ?? []) { if (p.object?.visible === false || walk.some((on) => p === on.person || p === on.double)) continue; let d = Infinity; for (const e of eyes) d = Math.min(d, p.position.distanceTo(e.position)); if (d < HEARD) near.push({ who: p, d }); }
    near.sort((a, b) => a.d - b.d);
    for (const { who, d } of near.slice(0, MOST)) {
      const on = walk.includes(who), p = who.position as Vector3; let w = this.known.get(who);
      if (!w || w.seen !== this.tick - 1 || Math.hypot(p.x - w.x, p.z - w.z) > 1.5) this.known.set(who, (w = { x: p.x, y: p.y, z: p.z, vx: 0, vz: 0, speed: 0, rest: 0, seen: 0, touching: new Map() }));
      const k = Math.min(1, dt * 14); w.vx += ((p.x - w.x) / dt - w.vx) * k; w.vz += ((p.z - w.z) / dt - w.vz) * k; w.speed = Math.hypot(w.vx, w.vz); w.x = p.x; w.y = p.y; w.z = p.z; w.seen = this.tick; w.rest -= dt;
      const o = this.count++ * 8, wide = clamp((on ? 1.75 : (who.body_?.height as number) || 1.75) / 1.75, 0.6, 1.7); this.bodies.set([p.x, p.y, p.z, REACH * wide, w.vx, w.vz, w.speed, 0], o);
      const now = new Map<number, number>(); let loud = -1, most = 0, face = -1, hold = 0;
      this.round(p.x, p.y, p.z, REACH * wide * 0.8, (i, deep) => {
        now.set(i, deep); const s = this.soft[this.kind[i]]!, size = this.size[i], much = s.give * s.high * size * (w!.touching.has(i) ? 0.5 : 1); hold += holds(s, size) * smooth(0, 0.3, deep);
        if (much > most) { most = much; loud = i; }
        if (deep > 0.2 && (w!.touching.get(i) ?? 0) <= 0.2 && s.give > 0.4 && s.high * size > 1.3 && (this.x[i] - p.x) * w!.vx + (this.z[i] - p.z) * w!.vz > 0) face = i;
      });
      w.touching = now; if (now.size) this.awake = 5;
      if (loud >= 0 && w.speed > 0.35 && w.rest <= 0) { w.rest = 0.5 - 0.3 * smooth(0.5, 4, w.speed); this.rustle(loud, w, Math.min(1.5, 0.35 + most * 0.5) * (on ? 1.4 : (1.4 + 3.6 * smooth(2, 9, d)) * wide)); }
      if (!on) continue; if (face >= 0 && w.speed > 2.5 && who.head.distanceTo(camOf(g, who).position) < 0.8 && g.time - this.slapped > 0.75) this.hit(who, face, w);
      const was = this.thick.get(who) ?? 0, now2 = was + (Math.min(1, hold) - was) * Math.min(1, dt * 7); this.thick.set(who, now2); slow(g, 1 - (1 - HELD) * now2 * Math.min(1, wild), who);
    }
    for (const r of this.rustles) if ((r.left -= dt) <= 0) r.sound.stop(0.22); this.rustles = this.rustles.filter((r) => r.left > 0);
  }
  /** Once per picture, when the camera stands where it will be. */
  frame(dt: number): void { this.slap?.frame(dt); }
  /**
   * One rustle, heard where the plant stands: louder and higher the faster somebody pushes through; dry wood snaps now and then. Others
   * are lifted with their distance: in a still night one hears them a dozen metres off, over the hiss of the tape.
   */
  private rustle(i: number, w: Walker, much: number): void {
    const s = this.soft[this.kind[i]]!, r = this.rng, at = new Vector3(this.x[i], Math.max(w.y + 0.1, this.y[i] + Math.min(1.2, s.high * this.size[i] * 0.5)), this.z[i]), fast = smooth(0.4, 4, w.speed), gain = much * (0.3 + 1.1 * fast) * (s.sound === 'grass' ? 0.45 : 1);
    this.excerpt(at, gain, (s.sound === 'grass' ? 1.3 : s.sound === 'twigs' ? 0.9 : 1) * (0.88 + 0.24 * fast) * r.range(0.93, 1.08), 0.25 + 0.35 * r.next());
    if (s.sound === 'twigs' && r.chance(0.12 + 0.35 * fast)) this.g.sound.play('twig_snap', { at, gain: (0.25 + 0.6 * fast) * Math.min(2.5, Math.max(1, much * 0.4)), rate: r.range(0.95, 1.3) });
  }
  /** A sapling in the face of somebody who runs. */
  private hit(who: any, i: number, w: Walker): void {
    const g = this.g, cam = camOf(g, who), at = cam.position.clone(), dx = this.x[i] - at.x, dz = this.z[i] - at.z, h = (who.heading * Math.PI) / 180, side = dx * Math.cos(h) + dz * Math.sin(h) < 0 ? -1 : 1, hard = smooth(2.2, 5, w.speed);
    this.slapped = g.time; at.x += Math.cos(h) * side * 0.15; at.z += Math.sin(h) * side * 0.15;
    cam.shake(0.25); g.sound.play('twig_snap', { at, gain: 0.45 + 0.4 * hard, rate: this.rng.range(1.15, 1.45) }); this.excerpt(at, 1.1 + 0.6 * hard, 1.25, 0.2); handsOf(g, who).rumble({ strong: 0.18, weak: 0.6, seconds: 0.08 }); this.slap?.start(side, this.rng, cam);
  }
  /** A short piece out of a long recording, never the same twice. */
  private excerpt(at: Vector3, gain: number, rate: number, seconds: number): void {
    const p = this.g.sound.play('crawl_brush', { at, gain, rate }) as Playing & { from?: number; long?: number }; if (p.long !== undefined && p.long > seconds + 1) p.from = this.rng.range(0.1, p.long - seconds - 0.8);
    if (p.long !== undefined) p.long = Math.min(p.long, seconds + 0.6); this.rustles.push({ sound: p, left: seconds });
  }
  end(): void { for (const r of this.rustles) r.sound.stop(0.22); this.rustles.length = 0; this.slap?.end(); this.slap = null; }
}
/** Leaves a player on foot this share of his pace for one step; of several shares the least counts. */
export const slow = (g: Game, share: number, who: object): void => Brake.of(g).ask(share, who);
/** Checks what a game sets as `wild`. */
export const tame = (where: string, v: unknown): number => { if (typeof v !== 'number' || !(v >= 0 && v <= 1)) fail(where, `it is ${v}`, 'give 1 for undergrowth that answers whoever walks through, 0 for none of that.'); return v; };
/** Holds players back, each once for all places he is in. It works between the game's own rules and his next step, so that `g.player.speed` is what he really does. */
class Brake {
  private static all = new WeakMap<Game, Brake>();
  static of(g: Game): Brake { let b = Brake.all.get(g); if (!b) { Brake.all.set(g, (b = new Brake())); g.engine.use('brush', b, 0.5); } return b; }
  private readonly shares = new Map<any, number>();
  ask(share: number, who: object): void { this.shares.set(who, Math.min(this.shares.get(who) ?? 1, share)); }
  step(dt: number): void {
    // In the air nobody wins his pace back, so there it must not be taken either.
    for (const [p, share] of this.shares) if (share < 0.99 && p.grounded !== false && !p.vehicle) { const f = brake(share, dt); p.velocity.x *= f; p.velocity.z *= f; }
    this.shares.clear();
  }
}

const { texture, uv, int, float, vec4 } = TSL as any;
interface Sight { readonly position: Vector3; readonly quaternion: Quaternion }
/** A twig that whips across the picture, close to the glass: out of focus, blurred, and white in the light of a lamp on the camera. */
class Slap {
  private mesh: Mesh; private t = 9; private side = 1; private turn = 0; private high = 0;
  /** Whose glass it crosses. */
  private eye: Sight | null = null;
  constructor(p: Palette, id: string, home: Object3D) {
    const q = new PlaneGeometry(0.42, 0.42), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 0.48 + 0.01, (1 - u.getY(i)) * 0.48 + 0.01);
    const m = new MeshStandardNodeMaterial({ side: 2, roughness: 0.9, metalness: 0, alphaTest: 0.4 }), c = texture(p.color, uv()).depth(int(p.layer(id))); m.colorNode = vec4(c.rgb, 1); m.opacityNode = c.a; m.roughnessNode = float(0.9); m.userData.surface = { thin: 0.5 };
    this.mesh = new Mesh(q, m); this.mesh.name = 'twig in the face'; this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.userData.rays = false; this.mesh.userData.solid = false; home.add(this.mesh);
  }
  start(side: number, r: Random, eye: Sight): void { this.eye = eye; this.t = 0; this.side = side; this.turn = r.range(-0.6, 0.6); this.high = r.range(-0.1, 0.05); }
  frame(dt: number): void {
    this.t += dt; const k = this.t / 0.3, on = k < 1; this.mesh.visible = on && k > 0.08; const eye = this.eye; if (!on || !eye) return; // unseen in its first picture: it has no motion yet
    // From the side it stood on, across, and back out: fast when it is let go.
    const x = this.side * (0.42 - 0.95 * smooth(0, 1, k)), y = this.high - 0.2 + 0.12 * Math.sin(k * 3.1), z = -0.42 + 0.14 * Math.sin(k * 3.1);
    this.mesh.quaternion.copy(eye.quaternion); this.mesh.rotateZ(this.side * (1.1 - 1.9 * k) + this.turn); this.mesh.position.set(x, y, z).applyQuaternion(eye.quaternion).add(eye.position);
  }
  end(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

/** The springs: one per soft plant. `lean` is metres sideways per metre of height, now and one picture ago; `rush` its speed. */
export const SPRINGS = /* wgsl */ `
struct Plant { at: vec3f, turn: f32, size: f32, up: u32, kind: u32, tint: f32 }
struct Bodies { dt: f32, n: f32, count: f32, spare: f32, b: array<vec4f, ${MOST * 2}> }
@group(0) @binding(0) var<uniform> bodies: Bodies;
@group(0) @binding(1) var<storage, read> plants: array<Plant>;
@group(0) @binding(2) var<storage, read> soft: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> lean: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> rush: array<vec2f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= bodies.n) { return; }
  let p = plants[id.x]; let s = soft[p.kind]; let high = s.y * p.size; let hip = clamp(high * 0.6, 0.25, 1.0); let dt = bodies.dt; let was = lean[id.x].xy; var v = rush[id.x];
  // Free: small plants swing fast, tall ones slowly, both three or four times.
  let w = 11.0 - 2.0 * min(high, 3.0); v += (-was * w * w - v * w * 0.32) * dt; var x = was + v * dt;
  var push = vec2f(0.0); var deep = 0.0;
  for (var i = 0; i < i32(bodies.count); i++) {
    let q = bodies.b[i * 2]; let m = bodies.b[i * 2 + 1]; let d = p.at.xz - q.xz; let far = length(d); let r = q.w + s.z * p.size * 0.5;
    if (far >= r || abs(p.at.y - q.y) > 2.0) { continue; }
    // Away from the body, and along with it when it moves.
    let away = select(d / max(far, 1e-3), vec2f(-m.y, m.x) / max(m.z, 1e-3), far < 0.04 && m.z > 0.1); push += normalize(away + m.xy / max(m.z, 0.3) * min(m.z * 0.3, 0.9) + vec2f(1e-4)) * (r - far); deep = max(deep, r - far);
  }
  if (deep > 0.0) { let to = mix(x, push * s.x / hip, (1.0 - exp(-dt * 18.0)) * smoothstep(0.0, 0.12, deep)); v = mix(v, (to - was) / max(dt, 1e-3), 0.5); x = to; }
  let l = length(x); if (l > 1.3) { x *= 1.3 / l; v *= 0.5; }
  lean[id.x] = vec4f(x, was); rush[id.x] = v;
}`;
