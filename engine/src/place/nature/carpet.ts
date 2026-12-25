import type { DataTexture, Object3D, PerspectiveCamera, Texture } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { ComputePass } from '../../gpu/gpu.ts';
import { Flora } from './flora.ts';
import type { Ground } from './ground.ts';
import { leafMaterial } from './materials.ts';
import { NOISE_WGSL } from './noise.ts';
import type { Palette } from './palette.ts';
import { blades, tuft } from './plants.ts';

const SIDE = 112;
/** A closed cover of grass round the camera, sown anew for every picture and always the same at the same place. */
export class Carpet {
  readonly flora: Flora;
  private pass: ComputePass;
  private own: { destroy(): void }[] = [];
  constructor(g: Game, home: Object3D, ground: Ground, wear: DataTexture, sheets: Palette, o: { /** Pictures of grass, or 'blades': mown, blade by blade. */ sheet: string; tall: number; step?: number; share?: number; tint?: number; /** Blades only: how many a cell has, and how wide. */ count?: number; wide?: number; /** Nothing nearer than this; another carpet covers it. */ from?: number }, lanes?: { map: DataTexture; track: 'walk' | 'ruts' }) {
    const step = o.step ?? 0.5, far = (SIDE / 2) * step, d = g.engine.device, r = g.engine.renderer as any, n = ground.nx, size = (n - 1) * ground.cell;
    const f = (this.flora = new Flora(g, { leaf: (q) => leafMaterial(sheets, q, { sky: g.engine.sky.map, glow: 0.3 }) })); f.grass = true; f.home = home;
    if (o.sheet === 'blades') for (let i = 0; i < 4; i++) { const n = o.count ?? 12, wide = o.wide ?? 0.0045, b = { tall: o.tall, spread: step * 0.72 }; f.kind({ name: 'carpet', looks: [{ parts: blades(90 + i, sheets.layer, { ...b, count: n, wide }), far: far * 0.5 }, { parts: blades(90 + i, sheets.layer, { ...b, count: Math.ceil(n * 0.5), wide: wide * 2 }), far: far * 0.97 }], radius: o.tall + step, middle: o.tall / 2 }); }
    else for (let i = 0; i < 4; i++) f.kind({ name: 'carpet', looks: [{ parts: tuft(o.sheet, 90 + i, sheets.layer, { size: o.tall, count: 3, spread: step * 0.8, planes: 2 }), far: 9 }, { parts: tuft(o.sheet, 90 + i, sheets.layer, { size: o.tall * 1.15, count: 2, spread: step * 0.8, planes: 1 }), far: far * 0.97 }], radius: o.tall + step, middle: o.tall / 2 });
    const row = Math.ceil((n * 4) / 256) * 256, T = d.createTexture({ label: 'ground heights', size: [n, n], format: 'r32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }), pad = new Float32Array((row / 4) * n);
    for (let j = 0; j < n; j++) pad.set(ground.h.subarray(j * n, j * n + n), (j * row) / 4);
    d.queue.writeTexture({ texture: T }, pad, { bytesPerRow: row }, [n, n]);
    r.initTexture(wear as Texture); if (lanes) r.initTexture(lanes.map as Texture);
    const u = d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), wearT = r.backend.get(wear).texture as GPUTexture, laneT = (lanes ? r.backend.get(lanes.map).texture : wearT) as GPUTexture;
    this.pass = g.engine.gpu.pass('grass', /* wgsl */ `${NOISE_WGSL}
struct Plant { at: vec3f, turn: f32, size: f32, up: u32, kind: u32, tint: f32 }
@group(0) @binding(0) var<uniform> u: array<vec4f, 2>; @group(0) @binding(1) var heights: texture_2d<f32>; @group(0) @binding(2) var wearT: texture_2d<f32>; @group(0) @binding(3) var<storage, read_write> plants: array<Plant>; ${lanes ? `@group(0) @binding(4) var laneT: texture_2d<f32>;
// Metres from the lanes: right of the middle and outside the edge, for the first and for the others.
fn lane(q: vec2f) -> vec4f { let n = vec2f(textureDimensions(laneT)); let p = clamp(q * n - 0.5, vec2f(0.0), n - 1.001); let i = vec2i(floor(p)); let f = fract(p); return mix(mix(textureLoad(laneT, i, 0), textureLoad(laneT, i + vec2i(1, 0), 0), f.x), mix(textureLoad(laneT, i + vec2i(0, 1), 0), textureLoad(laneT, i + vec2i(1, 1), 0), f.x), f.y) * 8.0 - 4.0; }` : ''}
fn y(p: vec2f) -> f32 { let q = clamp((p - u[1].xy) / ${ground.cell.toFixed(6)}, vec2f(0.0), vec2f(${n - 1}.0 - 0.001)); let i = vec2i(floor(q)); let f = fract(q); let a = textureLoad(heights, i, 0).x; let d = textureLoad(heights, i + 1, 0).x; let b = textureLoad(heights, i + vec2i(1, 0), 0).x; let c = textureLoad(heights, i + vec2i(0, 1), 0).x; return select(a + (c - a) * f.y + (d - c) * f.x, a + (b - a) * f.x + (d - b) * f.y, f.x > f.y); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${SIDE}u || id.y >= ${SIDE}u) { return; } let slot = id.y * ${SIDE}u + id.x; plants[slot].size = 0.0; let c = vec2i(floor(u[0].xz / ${step.toFixed(3)})) + vec2i(id.xy) - ${SIDE / 2}; let k = c * 3; let a = hash2(k + vec2i(1, 2)); let b = hash2(k + vec2i(2, 1)); let p = (vec2f(c) + vec2f(a, b)) * ${step.toFixed(3)};
  let q = (p - u[1].xy) / ${size.toFixed(4)}; if (any(q < vec2f(0.0)) || any(q > vec2f(1.0)) || distance(p, u[0].xz) > ${far.toFixed(1)} || distance(p, u[0].xz) < ${(o.from ?? 0).toFixed(1)} * (0.72 + 0.75 * hash2(k + vec2i(5, 2)))) { return; }${!lanes ? '' : lanes.track === 'walk' ? '\n  { let l = lane(q); if (min(l.y, l.w) + 0.09 * noise2(p * 1.9) + 0.06 * noise2(p * 5.3) < -0.1 + 0.5 * a * a) { return; } }' : '\n  { let l = lane(q); let k = 0.1 * noise2(p * 1.9); if ((l.y < 0.7 && abs(abs(l.x) - 0.86) + k < 0.3) || (l.w < 0.7 && abs(abs(l.z) - 0.86) + k < 0.3)) { return; } }'}
  let w = textureLoad(wearT, vec2i(q * vec2f(textureDimensions(wearT))), 0); let like = w.b * (1.0 - smoothstep(0.1, 0.4, w.r)) * ${(o.share ?? 1).toFixed(2)}; let e = hash2(k + vec2i(1, 1)); if (e > smoothstep(0.35, 0.75, like + 0.2 * noise2(p / 3.1))) { return; }
  let h = y(p); let n = normalize(vec3f(h - y(p + vec2f(0.5, 0.0)), 0.5, h - y(p + vec2f(0.0, 0.5)))); let v = vec2i(round(n.xz * 32767.0));
  let patch_ = 0.5 + 0.5 * noise2(p / 5.3); plants[slot] = Plant(vec3f(p.x, h - 0.01, p.y), a * 6.2831, (0.6 + 0.65 * b) * (0.7 + 0.6 * patch_), (u32(v.x) & 0xffffu) | ((u32(v.y) & 0xffffu) << 16u), u32(b * 3.999), (0.75 + 0.35 * patch_ + 0.15 * a) * u[0].w);
}`);
    const data = new Float32Array(8); this.own.push(T, u);
    f.feed = { count: SIDE * SIDE, fill: (enc: GPUCommandEncoder, cam: PerspectiveCamera, plants: GPUBuffer) => { const e = cam.matrixWorld.elements; data.set([e[12], e[13], e[14], o.tint ?? 1, ground.x0, ground.z0, 0, 0]); d.queue.writeBuffer(u, 0, data); this.pass.run(enc, { u, heights: T, wearT, plants, ...(lanes ? { laneT } : {}) }, [SIDE, SIDE], [8, 8]); } };
    f.commit();
  }
  end(): void { this.flora.end(); for (const o of this.own.splice(0)) o.destroy(); }
}
