import type { PerspectiveCamera } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { ComputePass } from '../../gpu/gpu.ts';
import { Flora } from './flora.ts';
import { barkMaterial, leafMaterial, stoneMaterial } from './materials.ts';
import type { Palette } from './palette.ts';
import { rock, sticks, tuft } from './plants.ts';
import type { Terrain } from './terrain.ts';

const SIDE = 64, STEP = 1.7;
/** What covers open ground: sheet of the grass, sheet of the bush, and shares of each at a place that suits it. */
export interface Cover { grass: string; bush: string; tufts: number; bushes: number; stones: number; /** height of the grass, metres */ tall: number; tint?: number }

/** Grass, stones, low bushes and driftwood round the camera, wherever it is on the land. Sown anew for every picture, always the same. */
export class Scrub {
  readonly flora: Flora;
  private pass: ComputePass; private readonly u: GPUBuffer;
  constructor(g: Game, terrain: Terrain, sheets: Palette, bark: Palette, stone: Palette, stoneSheet: string, c: Cover) {
    const f = (this.flora = new Flora(g, { leaf: (n) => leafMaterial(sheets, n, { sky: g.engine.sky.map }), stone: (n) => stoneMaterial(stone, stoneSheet, n, 1.05), bark: (n) => barkMaterial(bark, n) }));
    for (let i = 0; i < 3; i++) f.kind({ name: 'grass', looks: [{ parts: tuft(c.grass, 40 + i, sheets.layer, { size: c.tall, count: 4, spread: 0.75, planes: 2 }), far: 14 }, { parts: tuft(c.grass, 40 + i, sheets.layer, { size: c.tall * 1.2, count: 3, spread: 0.7, planes: 1 }), far: 46 }], radius: 1.3, middle: 0.2 });
    for (let i = 0; i < 2; i++) f.kind({ name: 'bush', looks: [{ parts: tuft(c.bush, 60 + i, sheets.layer, { size: 0.95, count: 4, spread: 0.6, planes: 2, sway: 0.5 }), far: 20 }, { parts: tuft(c.bush, 60 + i, sheets.layer, { size: 1.15, count: 2, spread: 0.4, planes: 2 }), far: 52 }], radius: 1.6, middle: 0.4 });
    for (let i = 0; i < 3; i++) f.kind({ name: 'stone', looks: [{ parts: { stone: rock(80 + i, 0, 2) }, far: 14 }, { parts: { stone: rock(80 + i, 0, 1) }, far: 52 }], radius: 1.3, middle: 0.3 });
    f.kind({ name: 'drift', looks: [{ parts: sticks(5, bark.layer, 7, 'bark_dark', 2.6), far: 40 }], radius: 2.6, middle: 0.1 });
    const d = g.engine.device, r = g.engine.renderer as any, raw = (t: any): GPUTexture => { r.initTexture(t); return r.backend.get(t).texture; }, u = (this.u = d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    this.pass = g.engine.gpu.pass('ground cover', /* wgsl */ `${terrain.code}
struct Plant { at: vec3f, turn: f32, size: f32, up: u32, kind: u32, tint: f32 }
@group(0) @binding(0) var<uniform> u: array<vec4f, 2>;
@group(0) @binding(1) var nearT: texture_2d<f32>; @group(0) @binding(2) var farT: texture_2d<f32>; @group(0) @binding(3) var gradeT: texture_2d<f32>;
@group(0) @binding(4) var<storage, read_write> plants: array<Plant>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${SIDE}u || id.y >= ${SIDE}u) { return; } let slot = id.y * ${SIDE}u + id.x; plants[slot].size = 0.0;
  let c = vec2i(floor(u[0].xz / ${STEP})) + vec2i(id.xy) - ${SIDE / 2}; let k = c * 5; let a = hash2(k + vec2i(1, 2)); let b = hash2(k + vec2i(3, 1)); let p = (vec2f(c) + vec2f(a, b)) * ${STEP};
  if (distance(p, u[0].xz) > ${((SIDE / 2) * STEP).toFixed(1)}) { return; }
  let h = landAt(p, 0.0, nearT, farT, gradeT); if (h.z < 0.4 || abs(h.x - u[0].y) > 60.0) { return; }
  let hx = landAt(p + vec2f(0.6, 0.0), 0.0, nearT, farT, gradeT).x; let hz = landAt(p + vec2f(0.0, 0.6), 0.0, nearT, farT, gradeT).x; let n = normalize(vec3f(h.x - hx, 0.6, h.x - hz)); let steep = 1.0 - n.y;
  let snow = h.x - u[0].w + 40.0 * noise2(p / 61.0); let shore = smoothstep(40.0, 10.0, h.z); let clump = 0.5 + 0.5 * noise2(p / 7.3) + 0.3 * noise2(p / 2.9); let e = hash2(k + vec2i(2, 4)); let g = hash2(k + vec2i(4, 3)); let s = hash2(k + vec2i(1, 4));
  var kind = 99u; var size = 0.0; let used = h.w;
  // Trodden strips keep short grass and small stones only.
  if (e < u[1].z * (0.35 + 1.6 * shore + 2.2 * smoothstep(0.12, 0.3, steep)) * (1.0 - 0.75 * used)) { kind = 5u + u32(g * 3.0); size = (0.05 + 0.5 * s * s * s) * mix(1.0, 0.25, used); }
  else if (shore > 0.35 && e > 0.985 && used < 0.5) { kind = 8u; size = 0.6 + s * 0.7; }
  else if (snow < 0.0 && steep < 0.3) {
    if (e > 1.0 - u[1].y * clump * (1.0 - used) * (1.0 - shore)) { kind = 3u + u32(g * 2.0); size = 0.5 + 0.8 * s; }
    else if (e > 0.98 - u[1].x * (0.35 + clump) * (1.0 - 0.8 * shore)) { kind = u32(g * 3.0); size = (0.55 + 0.65 * s) * mix(1.0, 0.34, used); }
  }
  if (kind == 99u) { return; }
  let q = vec2i(round(n.xz * 32767.0)); let up = (u32(q.x) & 0xffffu) | ((u32(q.y) & 0xffffu) << 16u);
  plants[slot] = Plant(vec3f(p.x, h.x - 0.02 - select(0.0, size * 0.27, kind >= 5u && kind < 8u), p.y), a * 6.2831, size, up, min(kind, 8u), (0.68 + 0.5 * b) * u[1].w);
}`);
    const res = { nearT: raw(terrain.tex.near), farT: raw(terrain.tex.far), gradeT: raw(terrain.tex.grades), u }, data = new Float32Array(8);
    f.feed = { count: SIDE * SIDE, fill: (enc: GPUCommandEncoder, cam: PerspectiveCamera, plants: GPUBuffer) => { const e = cam.matrixWorld.elements; data.set([e[12], e[13], e[14], terrain.snowline.value, c.tufts, c.bushes, c.stones, c.tint ?? 1]); d.queue.writeBuffer(u, 0, data); this.pass.run(enc, { ...res, plants }, [SIDE, SIDE], [8, 8]); } };
    f.home = terrain.root; f.commit();
  }
  end(): void { this.flora.end(); this.u.destroy(); }
}
