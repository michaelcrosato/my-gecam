import { Color, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { kelvin } from '../camera/electronics.ts';
import { fail, options } from '../core/errors.ts';
import type { Gpu } from '../gpu/gpu.ts';

export type LampKind = 'bulb' | 'panel' | 'tube' | 'spot' | 'headlamp' | 'window';
const TYPE: Record<LampKind, number> = { bulb: 0, panel: 1, tube: 2, spot: 3, headlamp: 4, window: 5 };

export interface LampOptions {
  kind?: LampKind;
  /** Total light in lumens. A 60 W bulb 800, a fluorescent tube 3000, a torch 60-150, a street lamp 8000-20000, a low beam 700. */
  lm?: number;
  /** Colour temperature: candle 1900, bulb 2700, halogen 3200, sodium street lamp 2050, daylight tube 5000, television 7500. */
  kelvin?: number;
  /** A colour instead of (on top of) the temperature: neon, tail lamps, police lights. */
  color?: string | number;
  /** Bulb and spot: radius of the glowing part in metres. Bigger is softer. */
  radius?: number;
  /** Panel and window: width and height. Tube: length. */
  size?: [number, number] | number;
  /** Spot: full angle of the beam, degrees, and how soft its edge is (0..1). */
  angle?: number;
  soft?: number;
}

/**
 * A lamp is an Object3D: parent it to a car, a hand or a ceiling. Spots and headlamps shine along -Z, panels from their -Z side,
 * tubes lie along X. `on` and `level` can change every step.
 * A window is not a lamp but an opening: put one into every window of a room, shining in, and daylight, dusk and moonlight come
 * through it cleanly. Its `level` is what glass and net curtains let through.
 */
export class Lamp extends Object3D {
  readonly isLamp = true;
  readonly kind: LampKind;
  /** The how manieth lamp of its world it is: by that it flickers differently from its neighbour, and in the same way whenever this world is made. */
  readonly nth = ++made;
  on = true;
  /** Dimmer: 1 is the rated output. */
  level = 1;
  /** Failing tube or loose wire: 0 steady .. 1 dying. */
  flicker = 0;
  /** What it gives right now, 0..1: switch, dimmer and flicker together. Below 0 as long as nobody has looked. */
  shine = -1;
  /** Half way there, for a lamp that comes and goes softly. */
  lag = 0;
  /** On for a moment only: a shot, a spark. Lit air and the memory of bounced light leave it out, so nothing glows on after it. */
  brief = false;
  readonly tint = new Color(1, 1, 1);
  lm: number;
  radius: number;
  size: [number, number];
  angle: number;
  soft: number;

  constructor(o: LampOptions = {}) {
    super();
    const v = options('lamp', o, { kind: ['bulb|panel|tube|spot|headlamp|window', 'bulb'], lm: 'positive?', kelvin: ['positive', 2900], color: 'color?', radius: 'positive?', size: 'array|positive?', angle: 'positive?', soft: ['number', 0.4] });
    this.kind = v.kind;
    this.lm = v.lm ?? { bulb: 800, panel: 2000, tube: 3000, spot: 120, headlamp: 700, window: 1 }[this.kind];
    this.radius = v.radius ?? { bulb: 0.03, panel: 0, tube: 0.016, spot: 0.02, headlamp: 0.06, window: 0 }[this.kind];
    this.size = Array.isArray(v.size) ? v.size : [v.size ?? (this.kind === 'tube' ? 1.2 : 1), 1];
    if ([0, 1].slice(0, this.kind === 'tube' ? 1 : 2).some((i) => !(this.size[i]! > 0 && this.size[i]! < Infinity))) fail('lamp', `size is ${JSON.stringify(v.size)}`, this.kind === 'tube' ? 'give its length in metres: size: 1.2.' : 'give width and height in metres, both above 0: size: [0.6, 0.45].');
    this.angle = v.angle ?? 40;
    this.soft = v.soft;
    if (this.angle >= 180) fail('lamp', `a beam ${this.angle} degrees wide`, "use kind: 'bulb' for light in all directions; a spot's angle is below 180.");
    if (this.kind === 'window') { this.level = 0.85; if (v.color !== undefined) this.tint.set(v.color); return; }
    this.tint.fromArray(kelvin(v.kelvin));
    if (v.color !== undefined) this.tint.set(v.color);
    // Lumens describe how bright it looks, so a deep red lamp needs more of its one colour.
    const l = 0.2126 * this.tint.r + 0.7152 * this.tint.g + 0.0722 * this.tint.b;
    this.tint.multiplyScalar(1 / Math.max(0.02, l));
  }
  /** For another copy of the run (core/link.ts): switch, dimmer and flicker. A picture tube or a fire dances by itself on every copy. */
  dances = false;
  facts(): [on: 0 | 1, level: number, flicker: number] { return [this.on ? 1 : 0, this.dances ? 1 : Math.round(this.level * 50) / 50, Math.round(this.flicker * 50) / 50]; }
  learn([on, level, flicker]: [number, number, number]): void { this.on = !!on; if (!this.dances) this.level = level; this.flicker = flicker; }
  /** What its bulb or tube glows with at full power; the list of lamps dims it. */
  glow: { mesh: { material: { emissiveIntensity: number } }; rated: number } | null = null;
  /** Points the beam (it runs along -Z) at a place of the world. */
  lookAt(x: Vector3 | number, y?: number, z?: number): void { super.lookAt(x as any, y as any, z as any); this.rotateY(Math.PI); }
  copy(l: this, deep = true): this {
    super.copy(l, deep); const { on, level, flicker, brief, lm, radius, angle, soft, kind } = l; Object.assign(this, { on, level, flicker, brief, lm, radius, angle, soft, kind, size: [...l.size] }); this.tint.copy(l.tint);
    const i = l.glow ? l.children.indexOf(l.glow.mesh as any) : -1, m = i >= 0 && deep ? (this.children[i] as any) : null; if (m) { m.material = m.material.clone(); this.glow = { mesh: m, rated: l.glow!.rated }; }
    return this;
  }
  /** Luminance of the glowing surface in cd/m2, for the material of the visible bulb. */
  get nits(): number {
    const a = this.kind === 'panel' ? Math.PI * this.size[0] * this.size[1] : this.kind === 'tube' ? Math.PI * Math.PI * 2 * this.radius * this.size[0] : 4 * Math.PI * Math.PI * this.radius ** 2;
    return (this.lm * this.level) / Math.max(1e-6, a);
  }
}

let made = 0;
/** Soft: a dying tube only goes down and comes back slowly, about every two seconds, and any lamp needs about half a second to follow its switch: twice `SLOW`, one after the other, so that whatever blinks fast hardly shows. */
const SLOW = 0.2;
function shining(l: Lamp, time: number, soft: boolean): number {
  let k = l.on ? l.level : 0;
  if (l.flicker > 0 && k > 0 && soft) return k * (1 - 0.92 * Math.min(1, Math.max(0, (Math.sin(time * 3.1 + l.nth * 7) - 1.2 + 1.7 * l.flicker) * 2)));
  if (l.flicker > 0 && k > 0) { const w = Math.sin(time * 47 + l.nth) * Math.sin(time * 13.7 + l.nth * 3) + Math.sin(time * 3.1 + l.nth * 7); if (w > 1.6 - 1.7 * l.flicker) k *= 0.08; }
  return k;
}

/** Lamps that can light one picture. When more are on, the ones that matter most from here win. */
export const MAX_LAMPS = 256;
const p = new Vector3(), u = new Vector3(), v = new Vector3(), q = new Quaternion(), s = new Vector3();

/** All lamps of the scene as one table on the graphics card, refreshed for every picture. */
export class LampList {
  readonly buffer: GPUBuffer;
  count = 0;
  /** How many of them are windows. They come first. */
  windows = 0;
  /** A brief lamp shines in this picture. */
  flash = false;
  private data = new Float32Array(MAX_LAMPS * 16);
  private kinds = new Uint32Array(this.data.buffer);
  private gpu: Gpu;
  constructor(gpu: Gpu) {
    this.gpu = gpu;
    this.buffer = gpu.buffer('lamps', MAX_LAMPS * 64, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
  }

  /** A new world: its lamps are counted from the first again. */
  begin(): void { made = 0; }
  /** `from` is where the camera is, or where all of them are on a divided screen: distant lamps give way when there are too many. `soft`: the player wants no flashes. */
  update(root: Object3D, time: number, from: Vector3 | readonly Vector3[], soft = false): void {
    this.count = 0; this.soft = soft; this.step = soft ? 1 - Math.exp(-Math.max(0, time - this.time) / SLOW) : 1; this.time = time; // asked again for the same moment nothing goes on
    this.flash = false;
    this.found.length = 0;
    this.walk(root);
    if (this.found.length > MAX_LAMPS) {
      for (const l of this.found) { p.setFromMatrixPosition(l.matrixWorld); this.rank.set(l, ((l.kind === 'window' ? 4000 : l.lm) * l.shine) / (25 + (Array.isArray(from) ? Math.min(...from.map((f) => p.distanceToSquared(f))) : p.distanceToSquared(from as Vector3)))); }
      this.found.sort((a, b) => this.rank.get(b)! - this.rank.get(a)!);
      this.found.length = MAX_LAMPS;
      // Same order every picture, so the light passes recognise last picture's lamps.
      this.found.sort((a, b) => a.id - b.id);
    }
    this.windows = 0;
    for (const l of this.found) if (l.kind === 'window') { this.put(l, time); this.windows++; }
    for (const l of this.found) if (l.kind !== 'window') this.put(l, time);
    this.gpu.device.queue.writeBuffer(this.buffer, 0, this.data, 0, Math.max(1, this.count) * 16);
  }

  private time = 0;
  private soft = false;
  /** Share of the way to its new brightness a lamp goes in this picture. */
  private step = 1;
  private found: Lamp[] = [];
  private rank = new WeakMap<Lamp, number>();
  private walk(o: Object3D): void {
    if (!o.visible) return;
    if ((o as Lamp).isLamp) { const l = o as Lamp, { soft } = this, to = shining(l, this.time, soft); if (l.shine < 0 || !soft) l.shine = l.lag = to; else { l.lag += (to - l.lag) * this.step; l.shine += (l.lag - l.shine) * this.step; } if (l.glow) l.glow.mesh.material.emissiveIntensity = l.glow.rated * l.shine; if (l.kind !== 'window' || l.shine > 0) this.found.push(l); } // also those that are off: they keep their numbers, and the light its memory
    for (const c of o.children) this.walk(c);
  }

  private put(l: Lamp, time: number): void {
    const k = l.shine;
    const o = this.count++ * 16, d = this.data, lm = l.lm * k;
    if (l.brief && lm > 1) this.flash = true;
    l.matrixWorld.decompose(p, q, s);
    u.set(1, 0, 0).applyQuaternion(q); v.set(0, 1, 0).applyQuaternion(q);
    let level: number;
    if (l.kind === 'window') { level = k; u.multiplyScalar((-l.size[0] / 2) * s.x); v.multiplyScalar((l.size[1] / 2) * s.y); }
    else if (l.kind === 'bulb') { level = lm / (4 * Math.PI * Math.PI * l.radius ** 2); d[o + 11] = l.brief ? 1 : 0; }
    else if (l.kind === 'panel') { level = lm / (Math.PI * l.size[0] * l.size[1] * s.x * s.y); u.multiplyScalar((-l.size[0] / 2) * s.x); v.multiplyScalar((l.size[1] / 2) * s.y); }
    else if (l.kind === 'tube') { level = lm / (Math.PI * Math.PI * 2 * l.radius * l.size[0]); u.multiplyScalar(l.size[0] / 2); }
    else {
      u.set(0, 0, -1).applyQuaternion(q);
      const angle = Math.max(0.1, l.angle), outer = Math.cos((angle * Math.PI) / 360), inner = Math.max(outer + Math.min(1e-5, (1 - outer) / 2), Math.cos((angle * (1 - 0.9 * Math.min(1, Math.max(0, l.soft))) * Math.PI) / 360)); // the shader needs some way between the two, however sharp the edge and narrow the beam
      // Peak candela from lumens: beam solid angle for a spot, a measured low beam for a headlamp (about 28 cd per lumen). The lumens of a spot are those inside its beam; the ring that spills beside it (0.08 of the peak in the shader) comes on top.
      level = l.kind === 'spot' ? lm / (2 * Math.PI * (1 - (0.6 * inner + 0.4 * outer))) : lm * 28;
      d[o + 11] = inner; d[o + 15] = outer;
    }
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; this.kinds[o + 3] = TYPE[l.kind];
    d[o + 4] = l.tint.r * level; d[o + 5] = l.tint.g * level; d[o + 6] = l.tint.b * level; d[o + 7] = l.radius;
    d[o + 8] = u.x; d[o + 9] = u.y; d[o + 10] = u.z;
    d[o + 12] = v.x; d[o + 13] = v.y; d[o + 14] = v.z;
  }
}
