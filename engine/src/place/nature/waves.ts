import type { Vector3 } from 'three/webgpu';

/**
 * The open sea as a sum of waves, as wind makes them: short steep ones and long ones below, each as fast as its length is in deep water, running with the wind or a little across it. There is one list of them for the picture
 * and for whatever floats: the shader's text is made of the same numbers, so a boat lies on the water one sees. How high each is follows from one number, the height sailors give (the mean of the highest third).
 */
const COUNT = 20, G = 9.81, SHORT = 1.35, LONG = 14, TAU = Math.PI * 2;
/** Numbers that look like chance and are always the same: every sea has these waves, and the shader is built once. */
const dice = (n: number): number => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
interface Wave { /** Its direction seen from the wind's: along it and across it. */ readonly c: number; readonly s: number; /** Radians for a metre, and for a second. */ readonly k: number; readonly w: number; readonly phase: number; /** How far water goes to and fro with it, as a share of how far it goes up and down: that makes crests sharp. */ readonly q: number; readonly length: number }
export const WAVES: readonly Wave[] = Array.from({ length: COUNT }, (_, i) => {
  const u = i / (COUNT - 1), T = SHORT * (LONG / SHORT) ** u * (1 + 0.05 * (dice(i + 3) - 0.5)), w = TAU / T, k = (w * w) / G, a = (dice(i + 31) * 2 - 1) * (1.15 - 0.75 * u) * (i % 3 ? 1 : 0.35);
  return { c: Math.cos(a), s: Math.sin(a), k, w, phase: dice(i + 71) * TAU, q: 0.62 + 0.3 * u, length: TAU / k };
});
/** Metres up and down of each wave in a sea of this height, with a swell of that height from far away below it. `length`: of the highest ones, from crest to crest, if it is not to be what the wind makes. */
export function sizesOf(height: number, swell: number, out = new Float32Array(COUNT), length?: number): Float32Array {
  const H = Math.max(0, height), Tp = length ? Math.max(1.6, Math.sqrt((TAU * length) / G)) : 3.9 * Math.sqrt(Math.max(0.03, H)), wp = TAU / Tp; let sum = 0; // as steep as a sea is that has had some hours of wind
  WAVES.forEach(({ w }, i) => { const x = (w - wp) / (0.085 * wp); out[i] = Math.exp(-1.25 * (wp / w) ** 4) / w ** 4 * 2.1 ** Math.exp(-0.5 * x * x); sum += out[i]!; });
  const all = sum > 0 ? (H * H) / 16 / sum : 0; WAVES.forEach(({ k, w }, i) => { const far = Math.exp(-(((TAU / w - 11) / 1.6) ** 2)); out[i] = Math.min(Math.sqrt(2 * out[i]! * all) + 0.32 * swell * far, 0.24 / k); });
  return out;
}

/** How much of their sharpness the crests keep, 1 all of it. Waves as steep as no water can be (`length`) would turn over, and then the picture and a hull no longer agree where the surface is: so they stay as high as they were asked for, and get rounder. What the wind makes is never as steep as that, up to nine metres. */
export function sharpOf(size: ArrayLike<number>): number { let steep = 0; for (let i = 0; i < COUNT; i++) steep += size[i]! * WAVES[i]!.k * WAVES[i]!.q; return Math.min(1, 0.9 / Math.max(0.01, steep)); }

/** The waves of one sea at one moment, for whoever has to know where the water is. */
export class Water {
  /** Metres up and down of each wave. */ readonly size = new Float32Array(COUNT);
  /** See `sharpOf`. */ sharp = 1;
  /** Where to the wind drives them, a line of length 1: x and z. */ toward: readonly [number, number] = [0, -1];
  /** Height of the still water. */ level = 0;
  /** How much of the waves there is at a place, 0..1: behind a mole there is less. */ share: ((x: number, z: number) => number) | null = null;
  /** Where the water that is now at a place would be without waves. */
  private readonly rest = { x: 0, z: 0 };
  /** Fills `rest`, and gives how much of the waves there is there: what is drawn asks it at that place as well, and beside a wall it changes within a step. */
  private home(x: number, z: number, t: number): number {
    const { rest: r, size, share, sharp, toward: [a, b] } = this; r.x = x; r.z = z; for (let n = 0; n < 3; n++) { const k = share ? share(r.x, r.z) : 1; let dx = 0, dz = 0; for (let i = 0; i < COUNT; i++) { const v = WAVES[i]!, A = size[i]!; if (A < 1e-4) continue; const ux = a * v.c - b * v.s, uz = b * v.c + a * v.s, s = Math.sin(v.k * (ux * r.x + uz * r.z) - v.w * t + v.phase) * A * v.q * k * sharp; dx -= ux * s; dz -= uz * s; } r.x = x - dx; r.z = z - dz; } return share ? share(r.x, r.z) : 1;
  }
  /** Height of the water there. */
  height(x: number, z: number, t: number): number {
    const k = this.home(x, z, t), { rest: r, size, toward: [a, b] } = this; let y = 0;
    for (let i = 0; i < COUNT; i++) { const v = WAVES[i]!, A = size[i]!; if (A > 1e-4) y += A * Math.cos(v.k * ((a * v.c - b * v.s) * r.x + (b * v.c + a * v.s) * r.z) - v.w * t + v.phase); } return this.level + y * k;
  }
  /** Which way is up on the water there, and how fast it goes: fills both, and gives its height. */
  at(x: number, z: number, t: number, up: Vector3 | null, goes: Vector3 | null): number {
    const k = this.home(x, z, t), { rest: r, size, sharp, toward: [a, b] } = this; let y = 0, sx = 0, sz = 0, vx = 0, vy = 0, vz = 0;
    for (let i = 0; i < COUNT; i++) {
      const v = WAVES[i]!, A = size[i]! * k; if (A < 1e-4) continue; const ux = a * v.c - b * v.s, uz = b * v.c + a * v.s, p = v.k * (ux * r.x + uz * r.z) - v.w * t + v.phase, C = Math.cos(p), S = Math.sin(p);
      y += A * C; sx -= A * v.k * ux * S; sz -= A * v.k * uz * S; vy += A * v.w * S; vx += A * v.w * v.q * sharp * ux * C; vz += A * v.w * v.q * sharp * uz * C;
    }
    up?.set(-sx, 1, -sz).normalize(); goes?.set(vx, vy, vz); return this.level + y;
  }
}

const n = (x: number): string => { const t = x.toFixed(6).replace(/0+$/, ''); return t.endsWith('.') ? `${t}0` : t; }, part = (i: number): string => `${'abcde'[i >> 2]}.${'xyzw'[i & 3]}`;
const HEAD = 'p: vec2f, t: f32, toward: vec2f, a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, small: f32, sharp: f32';
const each = (body: (v: Wave, i: number) => string): string => WAVES.map((v, i) => `  { let A = ${part(i)} * (1.0 - smoothstep(${n(v.length * 0.24)}, ${n(v.length * 0.48)}, small)); if (A > 0.0001) { let u = vec2f(toward.x * ${n(v.c)} - toward.y * ${n(v.s)}, toward.y * ${n(v.c)} + toward.x * ${n(v.s)}); let f = ${n(v.k)} * dot(u, p) - ${n(v.w)} * t + ${n(v.phase)}; ${body(v, i)} } }`).join('\n');
/** The same waves for shaders. `small`: metres between two points one can tell apart there; waves shorter than a few of those are left out. `sharp`: see `sharpOf`. */
export const WAVES_WGSL = {
  /** How far the water at rest at `p` is moved: sideways, up, sideways. */
  move: /* wgsl */ `fn seaMove(${HEAD}) -> vec3f {\n  var o = vec3f(0.0);\n${each((v) => `let s = sin(f) * A * ${n(v.q)} * sharp; o += vec3f(-u.x * s, A * cos(f), -u.y * s);`)}\n  return o;\n}`,
  /** Which way is up there, and in w how much the water is squeezed together: where that nears 1 a crest breaks. */
  form: /* wgsl */ `fn seaForm(${HEAD}) -> vec4f {\n  var g = vec2f(0.0); var w = 0.0;\n${each((v) => `let K = A * ${n(v.k)}; g += u * (K * sin(f)); w += K * ${n(v.q)} * sharp * cos(f);`)}\n  return vec4f(normalize(vec3f(g.x, max(0.25, 1.0 - w), g.y)), w);\n}`,
  /** Only the last, for what has broken there a moment ago. */
  squeeze: /* wgsl */ `fn seaSqueeze(${HEAD}) -> f32 {\n  var w = 0.0;\n${each((v) => `w += A * ${n(v.k * v.q)} * sharp * cos(f);`)}\n  return w;\n}`,
};
