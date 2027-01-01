import type { Engine } from '../engine.ts';
import type { ComputePass, Uniforms } from '../gpu/gpu.ts';
import type { View } from '../render/view.ts';

/** A deck in pause reads the same slanted tracks over and over: the picture shivers, and a bar of noise lies where the heads miss. */
const STILL = (u: string): string => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: StillU;
@group(0) @binding(1) var frozen: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
fn hash(p: vec3u) -> f32 { var v = p * vec3u(1664525u, 22695477u, 1103515245u) + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u); v.x += v.y * v.z; return f32(v.x & 0xffffffu) / 16777215.0; }
fn at(x: f32, y: i32) -> vec3f {
  let s = vec2i(textureDimensions(frozen)); let i = i32(floor(x)); let f = x - floor(x); let r = clamp(y, 0, s.y - 1);
  return mix(textureLoad(frozen, vec2i(clamp(i, 0, s.x - 1), r), 0).rgb, textureLoad(frozen, vec2i(clamp(i + 1, 0, s.x - 1), r), 0).rgb, f);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = textureDimensions(dst); if (any(id.xy >= s)) { return; }
  let n = u32(U.frame); let line = id.y / 2u;
  // Only one field is read, shown twice; it hops by a line because the two shows never land on the same place.
  let hop = i32(U.hop); let y = (i32(id.y) + hop) / 2 * 2;
  let d = (f32(id.y) - U.bar) / U.high; let near = exp(-d * d * 2.2) * U.k;
  let torn = (hash(vec3u(line, n, 7u)) - 0.5) * 34.0 * near + sin(f32(id.y) * 0.05 + U.frame * 0.7) * 1.1 * U.k + 9.0 * near * sign(d);
  var c = at(f32(id.x) + torn, y);
  let g = dot(c, vec3f(0.3, 0.59, 0.11));
  c = mix(c, vec3f(g), 0.32 * U.k + 0.6 * near); // colour lock slips
  // Noise bar: long white streaks between grey hash, thickest in the middle.
  let run = hash(vec3u(u32(f32(id.x) / (9.0 + 40.0 * hash(vec3u(line, n, 3u))) + 97.0 * hash(vec3u(line, n, 5u))), line, n));
  let grit = hash(vec3u(id.x / 3u, line, n * 3u + 1u));
  let hit = step(1.0 - 0.62 * near, run);
  c = mix(c, vec3f(0.42 + 0.58 * grit), hit * smoothstep(0.12, 0.5, near));
  c += (hash(vec3u(id.x / 2u, line, n + 11u)) - 0.5) * 0.05 * U.k;
  textureStore(dst, id.xy, vec4f(clamp(c * (1.0 - 0.06 * U.k * f32(id.y & 1u)), vec3f(0.0), vec3f(1.0)), 1.0));
}`;

/** The picture as it stood when somebody pressed pause, and all of them on a divided screen. */
export class Still {
  private e: Engine;
  private u: Uniforms<{ frame: number; k: number; bar: number; high: number; hop: number; pad: number }>;
  private pass: ComputePass;
  private readonly frozen = new Map<View, { texture: GPUTexture; anew: (fn: () => void) => void }>();
  private t = 0;
  private n = 0;
  on = false;
  constructor(e: Engine) {
    this.e = e;
    this.u = e.gpu.uniforms('still', { frame: 0, k: 0, bar: 0, high: 30, hop: 0, pad: 0 });
    this.pass = e.gpu.pass('still', STILL(this.u.wgsl('StillU')));
  }
  /** How far down the bar of noise comes to rest, of the height of the picture. */
  private foot = 0.86;
  /** Keeps the picture on the screen as it is now. */
  start(foot = 0.86): void {
    this.foot = foot; const { e, frozen } = this, views = e.panes.map((p) => p.view); for (const [v, f] of frozen) if (!views.includes(v)) { f.anew(() => undefined); frozen.delete(v); }
    for (const v of views) {
      const p = v.recorder.picture, enc = e.device.createCommandEncoder(); let f = frozen.get(v); if (!f) frozen.set(v, (f = { texture: null as unknown as GPUTexture, anew: e.gpu.renewable() }));
      if (f.texture?.width !== p.width || f.texture.height !== p.height) f.anew(() => { f.texture = e.gpu.texture('frozen', p.width, p.height, 'rgba16float'); });
      enc.copyTextureToTexture({ texture: p }, { texture: f.texture }, [p.width, p.height]); e.device.queue.submit([enc.finish()]);
    }
    this.on = true; this.t = 0;
  }
  stop(): void { this.on = false; }
  /** Shows it again, thirty times a second as the heads come round; the bar runs down and settles near the foot. */
  frame(dt: number): void {
    const { e } = this; if (!this.on || e.panes.some(({ view: v }) => this.frozen.get(v)?.texture.width !== v.recorder.picture.width)) return;
    const before = Math.floor(this.t * 30); this.t += dt;
    if (Math.floor(this.t * 30) === before) return;
    this.n = (this.n + 1) % 4096; const in_ = Math.min(1, this.t / 0.25), settle = 1 - Math.exp(-this.t * 1.6);
    for (const { view } of e.panes) {
      const p = view.recorder.picture, enc = e.device.createCommandEncoder({ label: 'still' });
      this.u.set({ frame: this.n, k: 0.55 + 0.45 * in_, bar: -20 + settle * (p.height * this.foot) + 5 * Math.sin(this.t * 0.9), high: 13 + 22 * Math.exp(-this.t * 1.4), hop: this.n & 1 }).upload();
      this.pass.run(enc, { U: this.u.buffer, frozen: this.frozen.get(view)!.texture, dst: p }, [p.width, p.height]);
      e.device.queue.submit([enc.finish()]);
    }
    e.show();
  }
}
