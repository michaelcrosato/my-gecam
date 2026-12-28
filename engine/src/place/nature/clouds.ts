import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, type Object3D, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game } from '../../contract.ts';
import { wrapTexture } from '../../render/interop.ts';
import { clamp, hash2, smooth } from './noise.ts';
import { fbm } from './materials.ts';

const { attribute, cameraPosition, clamp: clampN, cross, dot, float, length, mix, normalize, positionGeometry, smoothstep, texture, uniform, varying, vec2, vec3, vec4, int, exp } = TSL as any;

const CELL = 2300, SPAN = 3, PUFFS = 13, MOST = 760;
/** How much cloud hangs between the mountains, how high above the valley floor, and whether it rains or snows out of it. */
const SKY: Record<string, { many: number; base: number; big: number; dark: number; fall: number }> = {
  clear: { many: 0.1, base: 1500, big: 0.6, dark: 0, fall: 0 }, hazy: { many: 0.2, base: 1300, big: 0.7, dark: 0.1, fall: 0 }, broken: { many: 0.8, base: 1150, big: 1, dark: 0.15, fall: 0 }, overcast: { many: 1.2, base: 780, big: 1.15, dark: 0.45, fall: 0.1 },
  rain: { many: 1.5, base: 560, big: 1.2, dark: 0.7, fall: 0.8 }, storm: { many: 1.8, base: 620, big: 1.5, dark: 0.95, fall: 1 }, snow: { many: 1.35, base: 470, big: 1.1, dark: 0.35, fall: 0.8 }, fog: { many: 0.6, base: 250, big: 1, dark: 0.3, fall: 0 },
};
interface Heap { x: number; y: number; z: number; r: number; h: number; k: number; seed: number; fall: number }

/** Cloud between the mountains that one can fly round and into, and curtains of rain or snow under it. */
export class Clouds {
  readonly mesh: Mesh;
  private g: Game; private ground: (x: number, z: number) => number; private floor: number;
  private a = new Float32Array(MOST * 4); private b = new Float32Array(MOST * 4); private A: InstancedBufferAttribute; private B: InstancedBufferAttribute; private geo = new InstancedBufferGeometry();
  private now = { ...SKY.clear }; private drift = new Vector3(); private heaps: Heap[] = [];
  private sun = uniform(new Vector3(0, 1, 0)); private lux = uniform(new Vector3()); private dark = uniform(0); private time = uniform(0);
  private had = { set: -1, base: 0 };

  constructor(g: Game, home: Object3D, floor: number, ground: (x: number, z: number) => number) {
    this.g = g; this.floor = floor; this.ground = ground;
    this.now = { ...(SKY[g.sky.weather] ?? SKY.clear) };
    const q = this.geo;
    q.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); q.setAttribute('uv', new BufferAttribute(new Float32Array(8), 2)); q.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = new InstancedBufferAttribute(this.a, 4); this.B = new InstancedBufferAttribute(this.b, 4); this.A.setUsage(DynamicDrawUsage); this.B.setUsage(DynamicDrawUsage);
    q.setAttribute('at', this.A); q.setAttribute('how', this.B); q.instanceCount = 0;
    // at: middle, radius (negative: a curtain below a cloud); how: opacity, seed, light 0..1 from its place in the heap, height of a curtain
    const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: 2, color: 0x000000 }), at = attribute('at', 'vec4'), how = attribute('how', 'vec4'), curtain = at.w.lessThan(0), r = at.w.abs(), back = normalize(cameraPosition.sub(at.xyz)), right = normalize(cross(vec3(0, 1, 0), back).add(vec3(1e-4, 0, 0))), up = cross(back, right);
    m.positionNode = at.xyz.add(right.mul(positionGeometry.x).mul(r)).add(curtain.select(vec3(0, 1, 0).mul(positionGeometry.y).mul(how.w), up.mul(positionGeometry.y).mul(r).mul(0.72)));
    const p = positionGeometry.xy.toVarying(), seed = varying(how.y), t = this.time, isFall = varying(curtain.select(float(1), float(0))), d = length(p);
    const lump = fbm(p.mul(1.5).add(vec2(seed.mul(31.7), seed.mul(17.3))).add(vec2(t.mul(0.004), 0)), int(5)), fine = fbm(p.mul(5.2).add(vec2(seed.mul(11.1), t.mul(-0.01))), int(3));
    const puff = smoothstep(0.12, 0.62, float(1).sub(d).add(lump.mul(0.62)).add(fine.mul(0.16)).mul(smoothstep(1.0, 0.72, d))), streak = fbm(vec2(p.x.mul(5.5).add(p.y.mul(0.9)).add(seed.mul(41)), p.y.mul(0.7).add(t.mul(0.06))), int(3)), fall = smoothstep(1, 0.25, p.x.abs()).mul(smoothstep(-1, -0.45, p.y)).mul(smoothstep(1, 0.5, p.y)).mul(streak.mul(0.5).add(0.6));
    const far = varying(length(at.xyz.sub(cameraPosition))), size = varying(r), near = smoothstep(size.mul(0.12), size.mul(0.75), far).mul(smoothstep(5700, 4300, far));
    m.opacityNode = clampN(mix(puff.mul(0.62), fall.mul(0.34), isFall).mul(varying(how.x)).mul(near), 0, 1);
    // Light: sun on the side that faces it, a bright rim against it, sky from above, grey bellies.
    const skyT = texture(wrapTexture(g.engine.sky.map)), // The mean of the whole sky, worked out per corner: the same light the fog gets.
      sky = varying([0.05, 0.3, 0.55, 0.8].flatMap((a) => [0.296, 0.146].map((e) => skyT.sample(vec2(a, e)).level(0).rgb)).reduce((a: any, b: any) => a.add(b)).div(8)), view = varying(normalize(at.xyz.sub(cameraPosition))), into = dot(view, this.sun).max(0).pow(12), side = varying(how.z).add(lump.mul(0.35)).add(p.y.mul(0.22)).clamp(0, 1);
    const lit = this.lux.mul(side.mul(0.24).add(0.015).add(into.mul(0.5).mul(exp(puff.mul(-2.2))))), shade = sky.mul(mix(0.55, 1.15, side)).mul(mix(1, 0.6, this.dark));
    m.emissiveNode = mix(lit.add(shade), sky.mul(0.85), isFall);
    m.colorNode = vec4(0, 0, 0, 1);
    this.mesh = new Mesh(q, m); this.mesh.name = 'clouds'; this.mesh.frustumCulled = false; this.mesh.userData.rays = false; this.mesh.userData.solid = false;
    home.add(this.mesh);
  }

  /** How deep a point is inside a cloud, 0..1: for icing, bumps and blind flying. */
  at(p: { x: number; y: number; z: number }): number { let k = 0; for (const h of this.heaps) { const d = Math.hypot((p.x - h.x) / h.r, (p.y - h.y) / h.h, (p.z - h.z) / h.r); k = Math.max(k, smooth(1.05, 0.6, d) * h.k); } return k; }
  /** Rain or snow falling at a point out of a cloud above it, 0..1. */
  shower(p: { x: number; y: number; z: number }): number { let k = 0; for (const h of this.heaps) if (h.fall > 0 && p.y < h.y) k = Math.max(k, smooth(1, 0.5, Math.hypot(p.x - h.x, p.z - h.z) / h.r) * h.fall); return k; }

  frame(dt: number): void {
    const g = this.g, want = SKY[g.sky.weather] ?? SKY.clear, now = this.now, e = g.engine, c = e.eye.position, w = g.sky.wind, ang = (w.heading * Math.PI) / 180;
    for (const k of ['many', 'base', 'big', 'dark', 'fall'] as const) now[k] += (want[k] - now[k]) * Math.min(1, dt / 25);
    this.drift.x += Math.sin(ang) * w.speed * dt * 0.8; this.drift.z -= Math.cos(ang) * w.speed * dt * 0.8;
    // They are kilometres away and drift by a hand's width between two pictures: where they stand, and which of them is behind which, is worked out for every fourth one, or as soon as the camera is somewhere else.
    if (this.turn++ % 4 === 0 || Math.hypot(c.x - this.from.x, c.y - this.from.y, c.z - this.from.z) > 40) { this.from.copy(c); this.lay(c); }
    this.sun.value.copy(e.sky.keyDir); this.lux.value.fromArray(e.sky.keyLux); this.dark.value = now.dark; this.time.value = g.time;
    // Inside a cloud the air itself turns white.
    const air = e.air; if (air.density !== this.had.set) this.had.base = air.density;
    // The sky's own mist is meant for streets; over 30 km of country it would hide everything. Showers and cloud do the hiding here.
    air.density = this.had.set = this.had.base * 0.13 + this.at(c) ** 1.5 * 0.045 + this.shower(c) * 0.0022;
  }
  private turn = 0; private from = new Vector3();
  /** All of them round the camera, the furthest first. */
  private lay(c: Vector3): void {
    const e = this.g.engine, now = this.now; this.heaps.length = 0;
    const ci = Math.floor((c.x - this.drift.x) / CELL), cj = Math.floor((c.z - this.drift.z) / CELL);
    for (let j = cj - SPAN; j <= cj + SPAN; j++) for (let i = ci - SPAN; i <= ci + SPAN; i++) for (let s = 0; s < 2; s++) {
      const a = hash2(i * 13 + s, j * 17 + 5), k = smooth(0, 0.22, now.many * 0.62 - a);
      if (k <= 0.01) continue;
      const x = (i + hash2(i + 7, j * 3 + s)) * CELL + this.drift.x, z = (j + hash2(i * 5 + s, j + 11)) * CELL + this.drift.z, r = (330 + 620 * hash2(i * 3 + s, j * 7)) * now.big, h = r * (0.34 + 0.2 * hash2(i + s, j * 19)), y = Math.max(this.floor + now.base + 420 * (hash2(i * 29, j + s) - 0.35), this.ground(x, z) + h * 0.55);
      this.heaps.push({ x, y, z, r, h, k, seed: a * 97 + s * 13, fall: hash2(i * 41, j * 43 + s) < now.fall * 0.7 ? now.fall * k : 0 });
    }
    const list: { d: number; v: number[] }[] = [], sun = e.sky.keyDir;
    for (const h of this.heaps) {
      if (Math.hypot(h.x - c.x, h.y - c.y, h.z - c.z) > 6200 + h.r) continue;
      for (let i = 0; i < PUFFS; i++) {
        const u = hash2(i * 7 + 1, Math.floor(h.seed * 100)), v = hash2(i * 11 + 3, Math.floor(h.seed * 100) + 1), t = hash2(i * 5 + 2, Math.floor(h.seed * 100) + 2), a = u * 6.283, q = Math.sqrt(v) * 0.72, ox = Math.cos(a) * q, oz = Math.sin(a) * q, oy = (t - 0.35) * (1.1 - q), pr = h.r * (0.62 - 0.26 * q) * (0.8 + 0.4 * t), x = h.x + ox * h.r, y = h.y + oy * h.h, z = h.z + oz * h.r;
        list.push({ d: (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2, v: [x, y, z, pr, h.k, (h.seed + i * 0.37) % 7, clamp(0.5 + 0.55 * (ox * sun.x + oy * 1.3 * sun.y + oz * sun.z) + 0.25 * oy), 0] });
      }
      if (h.fall > 0) for (let i = 0; i < 3; i++) { const a = h.seed + i * 2.1, x = h.x + Math.cos(a) * h.r * 0.35, z = h.z + Math.sin(a) * h.r * 0.35, bottom = this.ground(x, z) - 20, top = h.y, half = Math.max(40, (top - bottom) / 2); list.push({ d: (x - c.x) ** 2 + (z - c.z) ** 2, v: [x, bottom + half, z, -h.r * 0.75, h.fall, (h.seed + i) % 7, 0.4, half] }); }
    }
    list.sort((p, q) => q.d - p.d);
    const n = Math.min(MOST, list.length), skip = list.length - n;
    for (let i = 0; i < n; i++) { const v = list[i + skip].v; this.a.set([v[0], v[1], v[2], v[3]], i * 4); this.b.set([v[4], v[5], v[6], v[7]], i * 4); }
    this.geo.instanceCount = n; this.A.needsUpdate = true; this.B.needsUpdate = true;
    this.mesh.visible = n > 0;
  }
  dispose(): void { this.geo.dispose(); const air = this.g.engine.air; if (air.density === this.had.set) air.density = this.had.base; }
}
