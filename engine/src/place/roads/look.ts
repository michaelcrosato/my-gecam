import { Color, DataArrayTexture, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, RepeatWrapping, SRGBColorSpace, type Texture, Vector2 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game } from '../../contract.ts';
import { aside } from '../../core/aside.ts';
import { Assets, type LibraryItem } from '../../core/assets.ts';
import { fail } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import { type Flat, pixels, texture as load } from '../../props/load.ts';
import { forAll } from '../../render/still-draws.ts';

const { abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, distance, dot, exp, float, floor, Fn, fract, fwidth, hash, int, length, max, min, mix, normalize, normalMap, normalWorldGeometry, positionGeometry, positionPrevious, positionWorld, pow, screenCoordinate, sin, smoothstep, sqrt, step, texture, uniformArray, uv, vec2, vec3, vec4 } = TSL as any;

/** A tiling surface: colour, and one picture with normal x, y and roughness. `mean` is its average colour, linear. */
export interface Skin { c: Texture; n: Texture; metres: number; mean: [number, number, number] }
/** Many small pictures in one: u0, v0, u1, v1, width and height in metres. */
export interface Atlas { c: Texture; at: Record<string, [number, number, number, number, number, number]> }
export interface Leaf { c: Texture; tiles: { u: [number, number, number, number]; w: number; h: number }[]; mean: [number, number, number] }
export interface Front { name: string; floors: number; columns: number; w: number; h: number; nits: number }
interface Fronts { c: DataArrayTexture; e: DataArrayTexture; fronts: Front[] }

/** Pictures stacked on top of each other become the layers of one texture. */
async function layers(bytes: Uint8Array<ArrayBuffer>, path: string): Promise<DataArrayTexture> {
  const { data, width: w, height } = await pixels(bytes, path), n = Math.round(height / w), t = new DataArrayTexture(data.subarray(0, w * w * n * 4), w, w, n);
  t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.userData.keep = true; // of the library: the next world finds it on the card
  t.needsUpdate = true;
  return t;
}
Assets.loader('roadskin', async (it: LibraryItem, get): Promise<Skin> => ({ c: await load(await get('c'), it.files.c, { of: it.id, srgb: true, tile: true }), n: await load(await get('n'), it.files.n, { of: it.id, tile: true }), metres: it.data!.metres, mean: it.data!.mean }));
Assets.loader('roadatlas', async (it, get): Promise<Atlas> => ({ c: await load(await get('c'), it.files.c, { of: it.id, srgb: true }), at: it.data!.at }));
Assets.loader('roadleaf', async (it, get): Promise<Leaf> => ({ c: await load(await get('c'), it.files.c, { of: it.id, srgb: true }), tiles: it.data!.tiles, mean: it.data!.mean }));
Assets.loader('roadfronts', async (it, get): Promise<Fronts> => ({ c: await layers(await get('c'), it.files.c), e: await layers(await get('e'), it.files.e), fronts: it.data!.fronts }));

/** Dirt for everything: R soft clouds, G streaks running down, B cracks, A speckle. Tiles. */
let dirt: DataTexture | null = null;
/** Grass on video is duller than on photographs: how much of its colour it keeps, and the olive that takes the place of the rest. */
const FRESH = 0.42, FADED = [1.12, 1, 0.52] as const, faded = (c: readonly number[]): number[] => { const l = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1; return c.map((v, i) => l * FADED[i] * (1 - FRESH) + v * FRESH); };
/** Clouds, runs, cracks and grain in one picture. It uses nothing from outside but the dice it is handed: a helper draws it (core/aside.ts), and it comes while the world is still being built. */
const far = aside('grime', (Dice: typeof Random) => ({ draw: (): Uint8Array<ArrayBuffer> => {
  const N = 256, r = new Dice(77), d = new Uint8Array(N * N * 4);
  const field = (cx: number, cy: number): Float32Array => {
    const v = Float32Array.from({ length: cx * cy }, r.next), o = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * cx, fy = (y / N) * cy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b), g = (p: number, q: number) => v[(q % cy) * cx + (p % cx)];
      o[y * N + x] = (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - w) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * w;
    }
    return o;
  };
  const sum = (list: [number, number, number][]) => { const o = new Float32Array(N * N); let t = 0; for (const [x, y, k] of list) { const f = field(x, y); t += k; for (let i = 0; i < o.length; i++) o[i] += f[i] * k; } return o.map((v) => v / t); };
  const cloud = sum([[4, 4, 1], [8, 8, 0.6], [16, 16, 0.35], [32, 32, 0.2], [64, 64, 0.12]]), drip = sum([[32, 2, 1], [64, 3, 0.8], [128, 4, 0.5], [16, 8, 0.5]]), wa = sum([[5, 5, 1], [11, 11, 0.5]]), wb = sum([[6, 6, 1], [13, 13, 0.5]]), ridge = sum([[7, 7, 1], [14, 14, 0.45], [28, 28, 0.2]]);
  const spread = (a: Float32Array, k: number) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.map((v) => Math.min(1, Math.max(0, 0.5 + (v - m) * k))); };
  const C = spread(cloud, 2), D = spread(drip, 2.2);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, sx = (x + Math.round(wa[i] * 40)) % N, sy = (y + Math.round(wb[i] * 40)) % N, e = Math.abs(ridge[sy * N + sx] - 0.5);
    d[i * 4] = C[i] * 255; d[i * 4 + 1] = D[i] * 255; d[i * 4 + 2] = Math.max(0, 1 - e * 42) * 255; d[i * 4 + 3] = r.next() * 255;
  }
  return d;
} }), Random);
function grime(): DataTexture {
  if (dirt) return dirt;
  const t = (dirt = new DataTexture(null, 256, 256)); t.userData.keep = true; Assets.owe(far('draw', 1e6, () => [[]]).result.then((d) => { t.image.data = d; t.needsUpdate = true; }));
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; return t;
}

/** Materials of which a road has only a few triangles here and there: long stretches share one mesh of them. */
const SPARSE = /^(glow\||flat\||signs_|mirror|reflector|marks|cuts|skid|floodlit|fence|city)/;

export interface SurfaceOptions {
  skin: string;
  /** Lanes and their width, for wheel tracks and oil; 0 lanes for a runway or a yard. */
  lanes: number;
  laneWidth: number;
  /** Half the paved width, where dust gathers. */
  half: number;
  /** 0 new .. 1 worn out: cracks, sealed joints, patches. */
  age?: number;
  /** Dark rubber along the racing line, 0..1. Then uv and extras come from the track: extra r is how far from the line. */
  rubber?: number;
  tint?: number;
  /** Takes the brown out of a photographed surface, or puts some in. */
  cast?: [number, number, number];
  /** Colour of the dust at the edges. */
  dust?: string;
  wheels?: number;
  oil?: number;
}

/** Of all who have light at eight in the evening so many still have it, by the hour: a city goes to bed. */
const AWAKE = [[0, 0.95], [1, 0.85], [2, 0.6], [3, 0.42], [4, 0.3], [5, 0.34], [6, 0.6], [7, 0.8], [18, 0.9], [20, 1], [24, 0.95]] as const;
/** The same for a time as `g.sky.time` gives it. */
export function awakeAt(time: string): number { const h = +time.slice(11, 13) + +time.slice(14, 16) / 60, i = AWAKE.findIndex(([at]) => at > h), [b, y] = AWAKE[i < 0 ? AWAKE.length - 1 : i]!, [a, x] = AWAKE[i < 0 ? AWAKE.length - 1 : i - 1]!; return b > a ? x + ((y - x) * (h - a)) / (b - a) : y; }

/**
 * Waves on the sea, layer upon layer: how long, m, which way they lie, how fast they go and how high they are. No two may lie along or across each other, and none may go into another a whole
 * number of times: from a bridge one would see a tablecloth.
 */
export const WAVES = [[8.3, 0.35, 0.022, 1], [22.7, 1.42, -0.014, 1.2], [3.1, 2.6, 0.06, 0.5], [61, 3.9, 0.006, 1]] as const;

/** Runs for which a road's paint is kept that none of them has used. */
const KEEP = 3;
/** Materials of roads. Made once and kept, so that every place after the first one builds without a hitch. */
export class Look {
  private static all = new WeakMap<object, Look>();
  static of(g: Game): Look { const a = (g as any).assets as Assets; let l = Look.all.get(a); if (!l) Look.all.set(a, (l = new Look(a))); l.begin(g); l.dusk(g.sky.night, awakeAt(g.sky.time)); return l; }
  /** 1 after dark: windows, signs and shop fronts shine. */
  readonly night = forAll(1);
  readonly time = forAll(0);
  /** How many windows of the city are still lit, of those that were in the evening. */
  readonly awake = forAll(1);
  dusk(night: boolean, awake: number): void { this.night.value = night ? 1 : 0; this.awake.value = awake; this.settle(); }
  private assets: Assets;
  private made = new Map<string, MeshStandardNodeMaterial>();
  /** In which run each was asked for last. Every heading of an airfield and every width of a road is a material of its own: what none of the last runs has used goes, or a game that throws dice for them keeps one for each run. */
  private used = new Map<string, number>(); private runs = 0; private run: WeakRef<object> | null = null;
  private begin(g: object): void { const r = (g as any).root ?? g; if (this.run?.deref() === r) return; this.run = new WeakRef(r); this.runs++; for (const [k, n] of this.used) if (n < this.runs - KEEP) { this.made.get(k)?.dispose(); this.made.delete(k); this.used.delete(k); } }
  private constructor(a: Assets) { this.assets = a; }

  skin(name: string): Skin { return this.assets.get<Skin>('road_' + name, 'roadskin', 'place'); }
  atlas(name: string): Atlas { return this.assets.get<Atlas>('road_' + name, 'roadatlas', 'place'); }
  leaf(name: string): Leaf { return this.assets.get<Leaf>('road_leaf_' + name, 'roadleaf', 'place'); }
  get fronts(): Fronts { return this.assets.get<Fronts>('road_fronts', 'roadfronts', 'place'); }

  private once(key: string, make: () => MeshStandardNodeMaterial): MeshStandardNodeMaterial {
    let m = this.made.get(key); this.used.set(key, this.runs);
    if (!m) { this.made.set(key, (m = make())); m.name = key; m.userData.sparse = SPARSE.test(key); this.settle(); }
    return m;
  }
  /** A node material with the plain values that rays use for it. */
  private base(mean: readonly number[], rough: number, ground?: string, surface?: object): MeshStandardNodeMaterial {
    const m = new MeshStandardNodeMaterial();
    m.color.setRGB(mean[0], mean[1], mean[2]); m.roughness = rough;
    if (ground) m.userData.ground = ground;
    if (surface) m.userData.surface = surface;
    return m;
  }
  private relief(n: any, strength: any): any { const xy = n.rg.mul(2).sub(1).mul(strength); return normalMap(vec3(xy, sqrt(max(float(1).sub(dot(xy, xy)), 0.05))).mul(0.5).add(0.5)); }

  /** Asphalt that has been driven on. uv = metres along and metres across from the middle; extra b, a = number of the piece of road. */
  road(o: SurfaceOptions): MeshStandardNodeMaterial {
    return this.once('road|' + JSON.stringify(o), () => {
      const k = this.skin(o.skin), G = grime(), age = o.age ?? 0.5, tint = o.tint ?? 1.2, m = this.base(k.mean.map((v) => v * tint), 0.82, 'asphalt'), ex = attribute('ex', 'vec4');
      const s = uv().x, x = uv().y, piece = floor(ex.z.mul(255).add(0.5)).add(floor(ex.w.mul(255).add(0.5)).mul(256)), seed = piece.mul(97);
      const near = clamp(float(1).sub(distance(positionWorld, cameraPosition).div(70)), 0, 1);
      const p = vec2(s, x).div(k.metres), a = texture(k.c, p).rgb, b = texture(k.c, vec2(p.y, p.x).mul(0.37).add(0.31)).rgb, nr = texture(k.n, p);
      const long = texture(G, vec2(s.div(83), x.div(9))).r, mid = texture(G, vec2(s.div(17), x.div(6.1)).add(0.4)), fine = texture(G, vec2(s.div(2.3), x.div(2.9)));
      let col = a.mul(0.6).add(b.mul(0.4)).mul(tint).mul(vec3(...(o.cast ?? [1, 1, 1]))), rough: any = nr.b.mul(0.22).add(0.74);
      // Stretches laid in different years: a change of grey at a straight cut.
      const cut = floor(s.div(118)).add(seed), tone = hash(cut).mul(0.42).add(0.8);
      const grit = texture(G, vec2(s.div(0.83), x.div(0.79)));
      col = col.mul(tone).mul(long.mul(0.4).add(0.8)).mul(mid.r.mul(0.3).add(0.85)).mul(fine.r.mul(0.34).add(0.83)).mul(mix(float(1), grit.a.mul(0.5).add(grit.r.mul(0.35)).add(0.58), near.mul(0.9)));
      let groove = float(0);
      if (o.lanes > 0) {
        const lane = x.div(o.laneWidth).add(o.lanes / 2), li = floor(clamp(lane, 0, o.lanes - 0.001)), lc = lane.sub(li).sub(0.5).mul(o.laneWidth), on = step(0, lane).mul(step(lane, o.lanes));
        const wheel = exp(pow(abs(lc).sub(0.76).div(0.27), 2).negate()).mul(on), oil = exp(pow(lc.div(0.3), 2).negate()).mul(on), use = hash(li.add(seed.mul(3)).add(11)).mul(0.6).add(0.7);
        groove = wheel;
        col = col.mul(wheel.mul(0.16 * (o.wheels ?? 1)).mul(use).add(1)).mul(float(1).sub(oil.mul(0.34 * (o.oil ?? 1)).mul(long.mul(0.9).add(0.35)).mul(use)));
        rough = rough.sub(wheel.mul(0.09)).sub(oil.mul(0.12).mul(mid.r));
        // Patches: a square cut out, filled darker or paler, with a line of tar around it.
        for (const [len, odds, off] of [[23, 0.3, 0], [37, 0.24, 500]] as const) {
          const c = floor(s.div(len)), id = c.add(li.mul(41)).add(seed).add(off), h0 = hash(id), h1 = hash(id.add(0.0).add(7000)), h2 = hash(id.add(15000)), h3 = hash(id.add(23000));
          const dx = abs(lc.sub(h2.sub(0.5).mul(o.laneWidth * 0.5))).sub(h1.mul(0.9).add(0.45)), ds = abs(fract(s.div(len)).sub(0.5).mul(len)).sub(h3.mul(h1).mul(len * 0.3).add(0.7)), e = max(dx, ds), hit = step(h0, odds * (0.4 + age));
          const inside = smoothstep(0.015, -0.015, e).mul(hit), seam = smoothstep(0.05, 0.02, abs(e.add(mid.b.mul(0.02)))).mul(hit);
          col = mix(col, a.mul(tint).mul(h3.mul(0.7).add(0.5)), inside.mul(0.85)); col = col.mul(float(1).sub(seam.mul(0.7))); rough = mix(rough, float(0.5), seam);
        }
        // Skid marks: two dark lines that start hard and drift.
        const sl = 67, sc = floor(s.div(sl)), sid = sc.add(li.mul(29)).add(seed).add(90000), q = fract(s.div(sl)).mul(sl).sub(hash(sid.add(1)).mul(25)), sL = hash(sid.add(2)).mul(24).add(6), t = clamp(q.div(sL), 0, 1), sx = lc.sub(hash(sid.add(3)).sub(0.5).mul(1.4)).sub(t.mul(t).mul(hash(sid.add(4)).sub(0.5)).mul(1.8));
        const skid = smoothstep(0.1, 0.05, abs(abs(sx).sub(0.72))).mul(step(0, q)).mul(step(q, sL)).mul(smoothstep(1, 0.3, t)).mul(step(hash(sid), 0.26)).mul(fine.a.mul(0.5).add(0.5));
        col = col.mul(float(1).sub(skid.mul(0.6))); rough = rough.sub(skid.mul(0.12));
        // The joint between two paving lanes.
        const joint = smoothstep(0.03, 0.01, abs(lc.abs().sub(o.laneWidth / 2).add(mid.g.sub(0.5).mul(0.05)))).mul(near.mul(0.7).add(0.3));
        col = col.mul(float(1).sub(joint.mul(0.45 * age + 0.1)));
      }
      // Cracks run along the wheel tracks or straight across; the worst have been filled with tar, which shines.
      const where = texture(G, vec2(s.div(41), x.div(13)).add(0.7)).r, along = texture(G, vec2(s.div(47), x.div(4.3)).add(0.21)).b, across = texture(G, vec2(s.div(5.9), x.div(31)).add(0.55)).b, crack = max(along.mul(smoothstep(0.7 - 0.25 * age, 0.85 - 0.2 * age, where)), across.mul(smoothstep(0.45 + 0.2 * age, 0.25 + 0.2 * age, where))).mul(fine.g.mul(0.6).add(0.55));
      col = col.mul(float(1).sub(crack.mul(0.35 + 0.45 * age)));
      // The worst have been filled: thin snakes of tar that wander along the lane, and some from side to side.
      const w = o.lanes > 0 ? o.laneWidth : 4.7, row = floor(x.div(w).add(40.5)), mid0 = fract(x.div(w).add(40.5)).sub(0.5).mul(w), tl = 43, tid = floor(s.div(tl)).add(row.mul(53)).add(seed).add(3300), tq = fract(s.div(tl)).mul(tl);
      const wander = texture(G, vec2(s.div(61), hash(tid.add(3)))).r.sub(0.5).mul(2.2).add(texture(G, vec2(s.div(9.1), hash(tid.add(9)))).r.sub(0.5).mul(0.3)), snake = smoothstep(0.05, 0.022, abs(mid0.sub(hash(tid.add(5)).sub(0.5).mul(1.7)).sub(wander))).mul(step(hash(tid), age * 0.42)).mul(step(hash(tid.add(1)).mul(16), tq)).mul(step(tq, float(tl).sub(hash(tid.add(2)).mul(17))));
      const cl = 21, cid = floor(s.div(cl)).add(seed).add(5100), cross = smoothstep(0.05, 0.022, abs(fract(s.div(cl)).sub(0.5).mul(cl).sub(texture(G, vec2(x.div(19), hash(cid.add(4)))).r.sub(0.5).mul(3)).sub(texture(G, vec2(x.div(3.3), hash(cid.add(8)))).r.sub(0.5).mul(0.35)))).mul(step(hash(cid), age * 0.4));
      const sealed = max(snake, cross).mul(near.mul(0.8).add(0.2)).mul(fine.r.mul(0.5).add(0.6)).min(1);
      col = mix(col, vec3(0.012), sealed.mul(0.78)); rough = mix(rough, float(0.46), sealed);
      if (o.rubber) { const line = exp(pow(ex.x.mul(2).sub(1).mul(7).div(1.9), 2).negate()); col = col.mul(float(1).sub(line.mul(o.rubber).mul(mid.g.mul(0.35).add(0.75)))); rough = rough.sub(line.mul(0.16 * o.rubber)); }
      // Grit gathers where no wheel goes.
      const d = new Color(o.dust ?? '#6b6458'), edge = smoothstep(o.half - 1.5, o.half - 0.05, abs(x).add(mid.r.mul(0.9).sub(0.45)));
      col = mix(col, vec3(d.r, d.g, d.b).mul(0.55).mul(fine.r.mul(0.7).add(0.6)), edge.mul(0.55)); rough = mix(rough, float(0.95), edge.mul(0.8));
      m.colorNode = col; m.roughnessNode = clamp(rough, 0.3, 1); m.normalNode = this.relief(nr, near.mul(0.55).mul(float(1).sub(groove.mul(0.4))));
      return m;
    });
  }

  /** Road paint: glass beads throw headlight back to where it came from. extra = colour and wear. */
  paint(): MeshStandardNodeMaterial {
    return this.once('paint', () => {
      const m = this.base([0.62, 0.62, 0.58], 0.6, 'asphalt', { retro: 1 }), ex = attribute('ex', 'vec4'), G = grime(), s = uv().x, x = uv().y, n = texture(G, vec2(s.div(1.9), x.div(1.1))), w = texture(G, vec2(s.div(31), x.div(17)));
      const chips = n.r.mul(0.62).add(n.a.mul(0.14)).add(w.r.mul(0.34)).sub(ex.w.mul(0.58));
      m.colorNode = ex.rgb.mul(ex.rgb).mul(n.g.mul(0.3).add(0.62)).mul(w.g.mul(0.3).add(0.75)); m.opacityNode = chips.add(0.42); m.alphaTest = 0.5; m.userData.cover = 0.85;
      m.roughnessNode = float(0.55);
      return m;
    });
  }
  /** Words and arrows on the road. uv from the atlas, extra as for paint. */
  marks(): MeshStandardNodeMaterial {
    return this.once('marks', () => {
      const m = this.base([0.6, 0.6, 0.56], 0.6, 'asphalt', { retro: 1 }), ex = attribute('ex', 'vec4'), G = grime(), n = texture(G, positionWorld.xz.div(1.7)), t = texture(this.atlas('marks').c, uv()).r;
      m.colorNode = ex.rgb.mul(ex.rgb).mul(n.g.mul(0.3).add(0.6)); m.opacityNode = t.mul(n.r.mul(0.8).add(1).sub(ex.w.mul(0.75))); m.alphaTest = 0.45; m.userData.cover = 0.5; m.roughnessNode = float(0.6);
      return m;
    });
  }

  /** Cast concrete with joints, streaks and soot. uv = metres along, metres up. extra r brightness, g soot, b panel length / 16 m, a scuffs of tyres. */
  concrete(skin = 'concrete_wall'): MeshStandardNodeMaterial {
    return this.once('concrete|' + skin, () => {
      const k = this.skin(skin), G = grime(), m = this.base(k.mean.map((v) => v * 0.8), 0.9, 'concrete'), ex = attribute('ex', 'vec4'), s = uv().x, h = uv().y, p = vec2(s, h).div(k.metres);
      const c = texture(k.c, p).rgb.mul(0.65).add(texture(k.c, p.mul(0.31).add(0.2)).rgb.mul(0.35)), nr = texture(k.n, p), drip = texture(G, vec2(s.div(5.3), h.div(7).add(0.2))).g, cloud = texture(G, vec2(s.div(23), h.div(11))).r, up = abs(normalWorldGeometry.y);
      const L = max(ex.z.mul(16), 0.01), seam = smoothstep(0.03, 0.012, abs(fract(s.div(L)).sub(0.5).mul(L))).mul(step(0.05, ex.z)).mul(step(up, 0.6)), panel = hash(floor(s.div(L)).add(900)).mul(0.16).add(0.92);
      let col = c.mul(ex.x.mul(1.6)).mul(panel).mul(cloud.mul(0.4).add(0.8)).mul(mix(float(1), smoothstep(0.75, 0.3, drip).mul(0.45).add(0.6), float(1).sub(up)));
      const scuff = smoothstep(0.75, 0.45, abs(h.sub(0.42).add(cloud.sub(0.5).mul(0.3)))).mul(smoothstep(0.45, 0.75, texture(G, vec2(s.div(37), h.div(1.4))).r)).mul(ex.w);
      col = col.mul(float(1).sub(seam.mul(0.6))).mul(float(1).sub(ex.y.mul(0.8).mul(cloud.mul(0.4).add(0.7)))).mul(float(1).sub(scuff.mul(0.7)));
      m.colorNode = col; m.roughnessNode = nr.b.mul(0.3).add(0.62); m.normalNode = this.relief(nr, 0.7);
      return m;
    });
  }

  /** Tunnel tiles behind years of exhaust. uv = metres along, metres above the road. */
  tiles(): MeshStandardNodeMaterial {
    return this.once('tiles', () => {
      const k = this.skin('tiles_tunnel'), G = grime(), m = this.base(k.mean.map((v) => v * 0.45), 0.45, 'tile'), s = uv().x, h = uv().y, p = vec2(s, h).div(k.metres), c = texture(k.c, p).rgb, nr = texture(k.n, p);
      const drip = texture(G, vec2(s.div(4.1), h.div(6))).g, cloud = texture(G, vec2(s.div(31), h.div(9))).r, sweep = texture(G, vec2(s.div(61), h.div(2.2))).r;
      const soot = clamp(smoothstep(1.7, 0.1, h).mul(0.55).add(smoothstep(2.6, 4.4, h).mul(0.35)).add(drip.sub(0.5).mul(0.5)).add(sweep.sub(0.5).mul(0.5)).add(0.28), 0, 0.92), gone = step(hash(floor(s.div(1.5)).add(floor(h.div(1.5)).mul(61)).add(400)), 0.035);
      m.colorNode = mix(c.mul(vec3(0.3, 0.3, 0.275)), vec3(0.03, 0.028, 0.024), soot).mul(cloud.mul(0.3).add(0.85)).mul(mix(float(1), float(0.35), gone));
      m.roughnessNode = mix(float(0.3), float(0.62), clamp(soot.mul(1.1), 0, 1)).add(nr.b.sub(0.5).mul(0.15)); m.normalNode = this.relief(nr, 0.6);
      return m;
    });
  }

  /** Everything painted or galvanised: rails, posts, frames, boxes. extra = colour, and roughness. */
  kit(): MeshStandardNodeMaterial {
    return this.once('kit', () => {
      const m = this.base([0.22, 0.22, 0.21], 0.6, 'metal'), ex = attribute('ex', 'vec4'), G = grime(), n = texture(G, vec2(positionWorld.x.add(positionWorld.z).div(2.7), positionWorld.y.div(3.9)));
      m.colorNode = ex.rgb.mul(ex.rgb).mul(n.g.mul(0.35).add(0.72)).mul(n.r.mul(0.3).add(0.85)); m.roughnessNode = ex.w; m.metalnessNode = step(ex.w, 0.55).mul(0.35);
      return m;
    });
  }
  /** Steelwork under floodlights: extra = colour, and how brightly it is lit. */
  floodlit(): MeshStandardNodeMaterial {
    return this.once('floodlit', () => { const m = this.base([0.5, 0.2, 0.08], 0.6, 'metal'), ex = attribute('ex', 'vec4'), n = texture(grime(), vec2(positionWorld.x.add(positionWorld.z).div(17), positionWorld.y.div(43))); m.colorNode = ex.rgb.mul(ex.rgb); m.emissiveNode = vec3(1, 0.55, 0.2).mul(ex.rgb).mul(ex.w.mul(60)).mul(n.r.mul(0.8).add(0.5)).mul(this.night); m.emissive.setRGB(1, 0.45, 0.15); m.emissiveIntensity = 14; return m; });
  }
  /** Small things that throw light back: reflectors on posts, cat's eyes, tape on barriers. extra = colour. */
  reflector(): MeshStandardNodeMaterial {
    return this.once('reflector', () => { const m = this.base([0.7, 0.6, 0.5], 0.4, 'metal', { retro: 1 }), ex = attribute('ex', 'vec4'); m.colorNode = ex.rgb.mul(ex.rgb); return m; });
  }
  /** Dark cuts milled into a shoulder. */
  marksDark(): MeshStandardNodeMaterial { return this.once('cuts', () => { const m = this.base([0.03, 0.03, 0.03], 0.9, 'asphalt'); m.colorNode = vec3(0.028); return m; }); }
  /** Rubber of locked wheels, thinning out. uv along starts at 0 for each mark; extra r how dark, g length / 64 m. */
  skid(): MeshStandardNodeMaterial {
    return this.once('skid', () => { const m = this.base([0.02, 0.02, 0.02], 0.9, 'asphalt'), ex = attribute('ex', 'vec4'), n = texture(grime(), vec2(uv().x.div(3.1), positionWorld.x.div(1.3))), t = uv().x.div(ex.y.mul(64).max(1)); m.colorNode = vec3(0.012); const thin = ex.x.mul(smoothstep(0, 0.12, t)).mul(smoothstep(1, 0.7, t)).mul(n.r.mul(0.6).add(0.55)), grain = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233)).add(this.time.mul(61.7))).mul(43758.5453)); m.opacityNode = step(grain, thin); m.alphaTest = 0.5; m.userData.cover = 0.5; return m; }); // new grain in every picture: the eye and the tape blend it to grey
  }
  /** Woven wire. Far away its lines are thinner than a pixel, and it becomes a veil. uv in metres. */
  /** Chain-link. Wires are drawn only while the lens can hold them apart: once a mesh covers fewer than four pixels nothing is left but posts, as on video. */
  fence(): MeshStandardNodeMaterial {
    return this.once('fence', () => {
      const m = this.base([0.35, 0.36, 0.35], 0.5, 'metal'), a = uv().x.add(uv().y).div(0.09), b = uv().x.sub(uv().y).div(0.09), pa = fwidth(a), pb = fwidth(b), pixels = float(1).div(max(max(pa, pb), 1e-5));
      const thick = (v: any, p: any) => step(abs(fract(v).sub(0.5)), max(float(0.03), p.mul(0.55))), wire = max(thick(a, pa), thick(b, pb));
      m.colorNode = vec3(0.3, 0.31, 0.3).mul(mix(float(0.6), float(1), smoothstep(4, 16, pixels))); m.opacityNode = wire.mul(step(4, pixels)); m.alphaTest = 0.5; m.userData.cover = 0.08; m.side = DoubleSide; m.roughnessNode = float(0.5);
      return m;
    });
  }
  /** Polished steel: shows the world. */
  mirror(): MeshStandardNodeMaterial { return this.once('mirror', () => { const m = this.base([0.86, 0.87, 0.88], 0.03, 'glass'); m.metalness = 1; return m; }); }
  /** Glass of lamps: seen, but their light comes from real lamps. */
  glow(name: string, hex: string, nits: number, always = false): MeshStandardNodeMaterial {
    return this.once('glow|' + name, () => { const m = this.base([0.02, 0.02, 0.02], 0.5, 'glass', { lamp: true, noShadow: true }); m.emissive.set(hex); m.emissiveIntensity = nits; m.userData.always = always; const c = m.emissive; m.emissiveNode = vec3(c.r, c.g, c.b).mul(nits).mul(always ? float(1) : this.night); return m; });
  }
  /** Old concrete slabs of six metres, laid along a heading: joints of tar, broken edges, oil where engines dripped, no two slabs alike. Extra r is how oily it is. */
  apron(heading: number): MeshStandardNodeMaterial {
    return this.once('apron|' + heading, () => {
      const k = this.skin('concrete_grey'), G = grime(), a = (heading * Math.PI) / 180, P = positionWorld, q = vec2(P.x.mul(Math.sin(a)).sub(P.z.mul(Math.cos(a))), P.x.mul(Math.cos(a)).add(P.z.mul(Math.sin(a)))), ex = attribute('ex', 'vec4'), m = this.base(k.mean.map((v) => v * 1.25), 0.85, 'concrete');
      const slab = floor(q.div(6)), id = slab.x.mul(57).add(slab.y.mul(131)).add(7000), tone = hash(id).mul(0.3).add(0.84), f = fract(q.div(6)).mul(6), edge = min(min(f.x, f.y), min(float(6).sub(f.x), float(6).sub(f.y))), shiftBy = vec2(hash(id.add(3)).mul(9), hash(id.add(5)).mul(9)), c = texture(k.c, q.add(shiftBy).div(k.metres)).rgb, n = texture(k.n, q.add(shiftBy).div(k.metres));
      const big = texture(G, q.div(53)), mid = texture(G, q.div(11.3)), fine = texture(G, q.div(2.7)), grit = texture(G, q.div(0.9));
      let col = c.mul(1.3).mul(tone).mul(big.r.mul(0.35).add(0.82)).mul(mid.r.mul(0.35).add(0.82)).mul(grit.r.mul(0.3).add(0.85));
      // Joints: tar, and along it the slab has crumbled.
      const crumble = fine.r.mul(0.09), joint = smoothstep(crumble.add(0.03), crumble.mul(0.4).add(0.008), edge); col = mix(col, vec3(0.016), joint.mul(0.88)); col = col.mul(smoothstep(0.0, 0.55, edge.add(fine.r.mul(0.3))).mul(0.3).add(0.7));
      // Some slabs have cracked from side to side.
      const bent = f.x.add(texture(G, vec2(f.y.div(17), hash(id))).r.sub(0.5).mul(3.4)).add(texture(G, vec2(f.y.div(2.9), hash(id.add(9)))).r.sub(0.5).mul(0.5)), crack = smoothstep(0.022, 0.006, abs(bent.sub(hash(id.add(1)).mul(3).add(1.5)))).mul(step(hash(id.add(2)), 0.34)); col = mix(col, vec3(0.03, 0.028, 0.022), crack.mul(0.85));
      // Oil: broad old stains and single drops, more of them where machines stand.
      const pool = smoothstep(0.7, 0.86, mid.r.mul(0.62).add(big.r.mul(0.22)).add(ex.x.mul(0.2))), cell = q.div(0.72), ci = floor(cell).add(3000), h = hash(ci.x.add(ci.y.mul(311))), drop = smoothstep(0.02, -0.02, length(fract(cell).sub(vec2(hash(ci.x.mul(3).add(ci.y.mul(7))).mul(0.5).add(0.25), hash(ci.x.mul(11).add(ci.y.mul(5))).mul(0.5).add(0.25)))).add(fine.r.sub(0.5).mul(0.3)).add(grit.r.sub(0.5).mul(0.16)).sub(h.mul(h).mul(h).mul(0.26).add(0.03))).mul(step(hash(ci.x.mul(17).add(ci.y.mul(13))), ex.x.mul(0.2).add(0.025)));
      col = col.mul(float(1).sub(pool.mul(0.55))).mul(float(1).sub(drop.mul(0.5))); const rust = smoothstep(0.72, 0.9, fine.g.mul(0.5).add(mid.b.mul(0.12)).add(big.g.mul(0.35))); col = mix(col, col.mul(vec3(1.15, 0.8, 0.55)), rust.mul(0.5));
      m.colorNode = col; m.roughnessNode = clamp(n.b.mul(0.2).add(0.76).sub(pool.mul(0.3)).sub(drop.mul(0.25)).sub(joint.mul(0.25)), 0.35, 1); m.normalNode = this.relief(n, float(0.5));
      return m;
    });
  }
  /** Corrugated sheet, painted long ago: uv in metres with v upwards. Extra is the colour of the paint; it runs, fades and rusts from below and from the bolts. */
  sheet(): MeshStandardNodeMaterial {
    return this.once('sheet', () => {
      const k = this.skin('metal_corrugated'), G = grime(), p = uv(), ex = attribute('ex', 'vec4'), m = this.base([0.24, 0.25, 0.24], 0.6, 'metal'), c = texture(k.c, p.div(k.metres)).rgb, n = texture(k.n, p.div(k.metres)), panel = floor(p.x.div(0.95)).add(floor(p.y.div(2.7)).mul(71)).add(900);
      const run = texture(G, vec2(p.x.div(4.7), p.y.div(37))).g, blot = texture(G, p.div(vec2(13, 9))).r, fine = texture(G, p.div(vec2(1.9, 2.6))), foot = smoothstep(1.5, 0, p.y.add(blot.sub(0.5).mul(1.6))), lap = smoothstep(0.05, 0.01, abs(fract(p.y.div(2.7)).mul(2.7).sub(0.04)));
      let col = ex.rgb.mul(ex.rgb).mul(c.g.div(k.mean[1]).mul(0.6).add(0.45)).mul(hash(panel).mul(0.24).add(0.86)).mul(blot.mul(0.4).add(0.78)).mul(run.mul(0.5).add(0.72)); col = col.mul(float(1).sub(lap.mul(0.45)));
      const rust = smoothstep(0.5, 0.78, run.mul(0.5).add(fine.r.mul(0.28)).add(foot.mul(0.42)).add(hash(panel.add(33)).mul(0.14)).sub(0.06)); col = mix(col, vec3(0.13, 0.05, 0.022).mul(fine.r.mul(0.9).add(0.5)), rust.mul(0.85));
      m.colorNode = col; m.roughnessNode = mix(float(0.55), float(0.92), rust); m.metalnessNode = float(0.15).mul(rust.oneMinus()); m.normalNode = this.relief(n, float(0.8));
      return m;
    });
  }
  /** Amber bulbs of a scoreboard: bright enough to be read in the sun, turned down after dark. */
  bulbs(): MeshStandardNodeMaterial {
    return this.once('glow|bulbs', () => { const m = this.base([0.3, 0.16, 0.02], 0.5, 'glass', { lamp: true, noShadow: true }); m.emissive.set(0xffa81c); m.emissiveIntensity = 260; m.colorNode = vec3(0.3, 0.16, 0.02); m.emissiveNode = vec3(1, 0.4, 0.012).mul(mix(float(17000), float(260), this.night)); return m; });
  }
  /** Signs: glass beads in the foil, and lit from inside where extra r says so (cd/m2 / 400). */
  signs(set: 'signs_jp' | 'signs_us'): MeshStandardNodeMaterial {
    return this.once(set, () => {
      const m = this.base([0.12, 0.2, 0.15], 0.5, 'metal', { retro: 0.55 }), ex = attribute('ex', 'vec4'), t = texture(this.atlas(set).c, uv()), G = grime(), n = texture(G, vec2(positionWorld.x.add(positionWorld.z).div(4.7), positionWorld.y.div(5.1)));
      const dirtAway = n.g.mul(0.25).add(n.r.mul(0.2)).add(0.62);
      m.colorNode = t.rgb.mul(dirtAway); m.opacityNode = t.a; m.alphaTest = 0.5; m.userData.cover = 0.95; m.emissiveNode = t.rgb.mul(ex.x).mul(400).mul(this.night).mul(n.r.mul(0.5).add(0.75));
      m.emissive.setRGB(0.12, 0.3, 0.2); m.emissiveIntensity = 14;
      return m;
    });
  }

  /** Whole building fronts. uv = window columns and floors; extra = kind of front / 255, seed, share of lit windows, brightness of the wall. */
  city(): MeshStandardNodeMaterial {
    return this.once('city', () => {
      const f = this.fronts, m = this.base([0.13, 0.125, 0.12], 0.8, 'concrete', { panes: true }), ex = attribute('ex', 'vec4'), kind = floor(ex.x.mul(255).add(0.5)), G = grime();
      const cells = uniformArray(f.fronts.map((q) => new Vector2(q.columns, q.floors))), nits = uniformArray(f.fronts.map((q) => q.nits)), cell = floor(uv()), seed = floor(ex.y.mul(255).add(0.5)), n = cells.element(int(kind)), t = uv().div(n), v = vec2(t.x, t.y.negate());
      const c = texture(f.c, v).depth(int(kind)).rgb, e = texture(f.e, v).depth(int(kind)).rgb, id = cell.x.add(200).add(cell.y.add(20).mul(431)).add(seed.mul(9973));
      // Offices empty floor by floor; flats one by one.
      const floorOn = hash(cell.y.add(20).add(seed.mul(131))), whole = step(kind, 0.5).add(step(3.5, kind).mul(step(kind, 6.5))), share = ex.z.mul(mix(float(1), floorOn.mul(floorOn).mul(2.6), whole.mul(0.75))).mul(this.awake);
      const on = step(hash(id), share), level = pow(hash(id.add(31)), 2.4).mul(1.2).add(0.07), tube = hash(id.add(77)), warm = mix(mix(vec3(1, 0.95, 0.87), vec3(0.84, 1, 0.95), step(tube, 0.62)), vec3(1, 0.72, 0.42), step(tube, 0.27)); // blinds, tubes, bulbs
      const stain = texture(G, vec2(uv().x.div(3), uv().y.div(4))).g.mul(0.4).add(0.72);
      m.colorNode = c.mul(ex.w.mul(2.3)).mul(stain).mul(hash(seed.add(5)).mul(vec3(0.3, 0.26, 0.2)).add(vec3(0.72, 0.75, 0.8))); m.roughnessNode = float(0.78);
      m.emissiveNode = e.mul(warm).mul(on).mul(level).mul(nits.element(int(kind))).mul(this.night);
      m.emissive.setRGB(1, 1, 0); m.emissiveIntensity = 3.5;           // for rays (`pane` in light/trace.ts): how bright, and what share is lit
      return m;
    });
  }

  /** The city floor far below a deck: dark roofs and yards, and streets that glow between them. */
  streets(): MeshStandardNodeMaterial {
    return this.once('streets', () => {
      const m = this.base([0.05, 0.05, 0.048], 0.9, 'asphalt'), G = grime(), p = positionWorld.xz, q = vec2(p.x.mul(0.94).add(p.y.mul(0.34)), p.y.mul(0.94).sub(p.x.mul(0.34))), n = texture(G, q.div(310));
      const road = (v: any, w: number, gap: number) => smoothstep(w, w * 0.6, abs(fract(v.div(gap)).sub(0.5).mul(gap))), a = road(q.x, 6, 74), b = road(q.y, 5, 58), big = max(road(q.x, 13, 444), road(q.y, 12, 406)), way = max(max(a, b), big), pools = pow(sin(q.x.add(q.y).mul(0.21)).mul(0.5).add(0.5), 2);
      const fine = texture(G, q.div(13)).r.mul(0.7).add(texture(G, q.yx.div(3.7)).g.mul(0.35)).add(0.5), above = smoothstep(4, 12, cameraPosition.y.sub(positionWorld.y)); // the light of thousands of lamps, for who looks down on it; in the street itself there are real ones
      m.colorNode = mix(vec3(0.075, 0.072, 0.066).mul(n.r.add(0.4)), vec3(0.05), way).mul(fine);
      m.emissiveNode = vec3(1, 0.66, 0.36).mul(way.mul(pools.mul(0.9).add(0.25)).mul(1.1).add(big.mul(0.8))).mul(n.r.mul(1.3).add(0.2)).mul(this.night).mul(above);
      m.emissive.setRGB(1, 0.66, 0.36); m.emissiveIntensity = 0.25;
      return m;
    });
  }

  /** Water at night or by day: small waves over a dark body, and wind lies on it in patches. */
  water(): MeshStandardNodeMaterial {
    return this.once('water', () => {
      const m = this.base([0.012, 0.018, 0.02], 0.12, 'water'), G = grime(), p = positionWorld.xz, t = this.time, far = clamp(distance(positionWorld, cameraPosition).div(500), 0, 1);
      const w = (scale: number, turn: number, v: number) => { const c = Math.cos(turn) / scale, s = Math.sin(turn) / scale; return texture(G, vec2(p.x.mul(c).sub(p.y.mul(s)).add(t.mul(v)), p.x.mul(s).add(p.y.mul(c)).add(t.mul(v * 0.4)))).rg.sub(0.5); };
      const wind = w(463, 0.7, 0).x.add(w(171, 2.2, 0).y.mul(0.8)).add(0.45), r = WAVES.map(([long, turn, v, high]) => w(long, turn, v).mul(high)).reduce((a, b) => a.add(b)).mul(clamp(wind, 0.12, 1.3).mul(1.5));
      m.colorNode = vec3(0.012, 0.018, 0.02); m.roughnessNode = mix(float(0.07), float(0.22), far);
      m.normalNode = normalize(cameraViewMatrix.mul(vec4(normalize(vec3(r.x.mul(0.11), 1, r.y.mul(0.11))), 0)).xyz);
      return m;
    });
  }

  /** Leaves and grass as cut-outs. extra r shade, g how far it bends in the wind. */
  foliage(name: string, tint = 1): MeshStandardNodeMaterial {
    return this.once(`leaf|${name}|${tint}`, () => {
      const l = this.leaf(name), m = this.base(l.mean.map((v) => v * tint), 0.85, 'leaves', { thin: 0.45 }), ex = attribute('ex', 'vec4'), t = texture(l.c, uv()), P = positionWorld, grain = length(fwidth(P)), far = clamp(grain.sub(0.012).div(0.06), 0, 1); // metres of tree in one pixel: a long lens sees twigs where the eye sees a clump
      // Small copies of a twig melt into one flat leaf: far away, clumps of light and dark and ragged edges come from noise in space instead.
      const clump = texture(grime(), vec2(P.x.add(P.z.mul(0.7)).div(3.3), P.y.sub(P.z.mul(0.6)).div(2.9))), fleck = texture(grime(), vec2(P.x.sub(P.y.mul(0.4)).div(1.1), P.z.add(P.y).div(1.2)));
      const dull = mix(t.rgb, dot(t.rgb, vec3(0.3, 0.6, 0.1)).mul(vec3(1.04, 1, 0.62)), 0.5); // leaves are greyer than one thinks, above all on video
      m.side = DoubleSide; m.colorNode = dull.mul(ex.x.mul(1.25)).mul(tint).mul(mix(float(1), clump.r.mul(1.15).add(fleck.r.mul(0.7)).add(0.05), far)); m.opacityNode = clamp(t.a.mul(mix(float(1.15), float(({ fir: 4.6, shrub: 3.2, undergrowth: 3, grass_dry: 3.4, grass_green: 3 } as Record<string, number>)[name] ?? 2.2), far)).sub(mix(float(0), clump.g.mul(0.9).add(fleck.g.mul(1.3)).sub(0.42), far)), 0, 1); m.alphaTest = 0.5; m.userData.cover = 0.5; m.roughnessNode = float(0.82);
      const wood = step(0.5, ex.y); m.colorNode = mix(m.colorNode as any, vec3(0.115, 0.095, 0.07).mul(ex.x).mul(fleck.g.mul(0.7).add(0.55)), wood); m.opacityNode = max(m.opacityNode as any, wood);
      return m;
    });
  }

  /** Seen by light only: stands for the leaves of a whole crown, or without a name for a trunk. */
  shade(name: string, tint = 1): MeshStandardNodeMaterial {
    return this.once(`shade|${name}|${tint}`, () => {
      const m = this.base(name ? this.leaf(name).mean.map((v) => v * tint * 0.7) : [0.08, 0.07, 0.055], 0.9, 'leaves', name ? { thin: 0.3 } : undefined);
      if (name) { m.side = DoubleSide; m.alphaTest = 0.5; m.userData.cover = 0.42; }
      m.colorWrite = false; m.depthWrite = false; m.colorNode = vec3(0);
      return m;
    });
  }

  /** Ground that is not road: two surfaces that mix by extra r, both laid by world position so that pieces meet without a seam. */
  ground(name: string, o: { flat: string; steep?: string; other?: string; tint?: number; surface: string; steepAt?: [number, number]; woods?: string; otherTint?: number; otherHue?: string; dull?: string; rugged?: boolean; turf?: boolean }): MeshStandardNodeMaterial {
    return this.once(`ground|${name}|${JSON.stringify(o)}`, () => {
      const A = this.skin(o.flat), B = o.steep ? this.skin(o.steep) : null, C = o.other ? this.skin(o.other) : null, G = grime(), tint = o.tint ?? 1, m = this.base((/^grass/.test(o.flat) ? faded(A.mean) : A.mean).map((v) => v * tint), 0.95, o.surface), ex = attribute('ex', 'vec4'), P = positionWorld, N = abs(normalWorldGeometry);
      // Noise in two sizes, one of them turned: from the air nobody finds its tiles.
      const turned = vec2(P.x.mul(0.8).add(P.z.mul(0.6)), P.z.mul(0.8).sub(P.x.mul(0.6))), free = (a: number, b: number): any => texture(G, P.xz.div(a)).add(texture(G, turned.div(b).add(0.37))).sub(1).mul(0.72).add(0.5).clamp(0, 1);
      const big = free(67, 109).r, small = free(9.3, 14.9).r, plan = (k: Skin, q: any, green = false) => { const u = q.div(k.metres), c: any = texture(k.c, u).rgb.mul(0.6).add(texture(k.c, vec2(u.y, u.x).mul(0.29).add(0.17)).rgb.mul(0.4)); return { c: green ? mix(dot(c, vec3(0.3, 0.6, 0.1)).mul(vec3(...FADED)), c, FRESH) : c, n: texture(k.n, u) }; };
      const a = plan(A, P.xz, /^grass/.test(o.flat) && !o.turf); if (o.rugged) a.c = a.c.mul(pow(a.c.g.div(A.mean[1]), 0.8).clamp(0.25, 2.4)); let col = a.c.mul(tint), rough: any = a.n.b.mul(0.3).add(0.68), nr: any = a.n.rg.mul(2).sub(1);
      if (o.turf) {
        // Mown grass as video shows it: dull olive, dry in places, dark clumps, and stripes where the mower went up and down beside the road.
        const broad = texture(G, vec2(P.x.mul(0.83).add(P.z.mul(0.56)), P.z.mul(0.83).sub(P.x.mul(0.56))).div(739)).r, away = smoothstep(0.12, 0.9, length(fwidth(P))), calm = (v: any) => mix(v, float(0.5), away.mul(0.85)); // from the air the small patterns would show their tiles
        const mid = calm(free(23, 37).r), clump = free(4.3, 7.1), tiny = texture(G, P.xz.div(1.3)), across = uv().y;
        col = mix(vec3(0.06, 0.066, 0.026), vec3(0.145, 0.122, 0.064), smoothstep(0.4, 0.78, calm(big).mul(0.34).add(broad.mul(0.3)).add(mid.mul(0.3)).add(calm(clump.r).mul(0.16))).mul(0.8));
        col = mix(col, vec3(0.028, 0.036, 0.015), smoothstep(0.56, 0.8, clump.r).mul(0.6)).mul(pow(a.c.g.div(A.mean[1]), 0.85).clamp(0.35, 1.9)).mul(tiny.r.mul(0.5).add(0.75));
        col = col.mul(smoothstep(-0.3, 0.3, sin(across.mul(Math.PI / 2.3))).sub(0.5).mul(0.22).mul(step(0.01, abs(across))).add(1));
        // Along the tarmac it is worn down to earth and grey with dust, and crumbs of rubber lie in it.
        const worn = smoothstep(0.35, 0.8, ex.w.add(clump.r.sub(0.5).mul(0.7)).add(mid.sub(0.5).mul(0.4)));
        col = mix(col, vec3(0.125, 0.106, 0.08).mul(tiny.r.mul(0.6).add(0.7)), worn.mul(0.85)); col = mix(col, vec3(0.018), step(0.88, tiny.a).mul(smoothstep(0.5, 1, ex.w)).mul(0.75)); m.color.setRGB(0.085, 0.08, 0.036);
      }
      if (o.dull) { const D = new Color(o.dull); col = mix(col, vec3(D.r, D.g, D.b).mul(a.c.g.mul(5)).min(0.5), big.mul(0.5).add(small.mul(0.3))); }
      if (C) { const c = plan(C, P.xz, /^grass/.test(o.other!) && !o.turf), k = smoothstep(0.35, 0.65, ex.x.add(small.sub(0.5).mul(0.5)).add(big.sub(0.5).mul(0.3))); { const q = new Color(o.otherHue ?? '#ffffff'); col = mix(col, c.c.mul(o.otherTint ?? 1).mul(vec3(q.r, q.g, q.b)), k); } nr = mix(nr, c.n.rg.mul(2).sub(1), k); }
      if (B) {
        const [s0, s1] = o.steepAt ?? [0.78, 0.6], k = smoothstep(s0, s1, N.y.add(small.sub(0.5).mul(0.16))), side = step(N.x, N.z), q = mix(vec2(P.z, P.y.negate()), vec2(P.x, P.y.negate()), side), b = plan(B, q);
        if (o.rugged) {
          // Rock is broken into layers and blocks, and water has run down it.
          const layer = texture(G, vec2(q.x.div(41), q.y.div(5.3))).r, block = texture(G, q.div(vec2(7.7, 5.1))).b, run = texture(G, vec2(q.x.div(13), q.y.negate().div(29))).g;
          b.c = b.c.mul(vec3(0.5, 0.62, 0.78)).mul(pow(b.c.g.div(B.mean[1]), 0.7).clamp(0.3, 2.2)).mul(smoothstep(0.2, 0.8, layer).mul(0.75).add(0.45)).mul(block.mul(0.55).oneMinus()).mul(run.mul(0.7).add(0.55));
          b.n = b.n.add(vec4(0, layer.sub(0.5).mul(0.9), 0, 0));
        }
        col = mix(col, b.c, k); nr = mix(nr, b.n.rg.mul(2).sub(1).mul(1.3), k); rough = mix(rough, float(0.85), k);
      }
      col = col.mul(o.turf ? float(1) : big.mul(0.5).add(0.75)).mul(o.turf ? float(1) : small.mul(0.35).add(0.82)).mul(ex.y.mul(0.8).oneMinus());
      // Far off, woods are only a rough dark fleece: extra b.
      const f1 = free(31, 47), f2 = free(88, 137), f3 = texture(G, vec2(P.x.mul(0.71).add(P.z.mul(0.7)), P.y.mul(2.7).add(P.z.mul(0.71)).sub(P.x.mul(0.7))).div(27)), wood = ex.z.mul(f2.r.mul(1.6).add(0.2)).min(1), W = new Color(o.woods ?? '#2c3a20');
      col = mix(col, vec3(W.r, W.g, W.b).mul(f1.r.mul(0.5).add(f3.r.mul(0.75)).add(0.15)).mul(f2.g.mul(0.5).add(0.7)), wood); // f3 climbs with the hill: from the side woods are high, not lines
      const n = normalize(normalWorldGeometry.add(vec3(nr.x, 0, nr.y).mul(0.55)).add(vec3(f1.r.sub(0.5), 0, f1.g.sub(0.5)).mul(wood).mul(1.3)));
      m.colorNode = col; m.roughnessNode = clamp(rough, 0.4, 1); m.normalNode = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
      return m;
    });
  }

  /** A photographed flat of the picture library, with its glow. */
  flat(id: string, o: { glow?: number; own?: number; retro?: number; double?: boolean } = {}): MeshStandardNodeMaterial {
    return this.once(`flat|${id}|${JSON.stringify(o)}`, () => {
      const f = this.assets.get<Flat>(id, 'picture', 'place'), m = this.base([0.25, 0.25, 0.25], 0.8, 'wood', o.retro ? { retro: o.retro } : undefined), c = texture(f.color, uv()).rgb;
      m.colorNode = c; m.map = f.color; m.roughnessNode = float(0.8);
      if (o.double) m.side = DoubleSide;
      const g = f.glow ? texture(f.glow, uv()).rgb.mul(f.nits * (o.glow ?? 1)) : vec3(0), own = c.mul(o.own ?? 0);
      if (f.glow || o.own) { m.emissiveNode = g.add(own).mul(this.night); m.emissive.set(0xffffff); m.emissiveMap = f.glow ?? f.color; m.emissiveIntensity = f.glow ? f.nits * (o.glow ?? 1) : (o.own ?? 0); }
      return m;
    });
  }

  /**
   * Lamps far away: a point of light smaller than a pixel would flicker, so it is drawn as a dot that never gets smaller than about one
   * pixel and dims to make up for it. position = where it is, uv = corner, extra = colour and phase of blinking (0 steady), `ray` = radius, log10 cd/m2, metres at which the real lamp takes over.
   */
  glints(): MeshStandardNodeMaterial {
    return this.once('glints', () => {
      const m = this.base([0, 0, 0], 1), ex = attribute('ex', 'vec4'), ray = attribute('ray', 'vec3'), move = attribute('travel', 'vec4'), c = uv().sub(0.5).mul(2), P = positionGeometry.add(vec3(move.x, 0, move.y).mul(fract(this.time.mul(move.w).div(max(move.z, 1))).mul(move.z))), away = distance(P, cameraPosition), pixel = away.mul(2).div(cameraProjectionMatrix.element(int(1)).y.mul(540)), size = max(ray.x, pixel.mul(1.15));
      const R = vec3(cameraViewMatrix.element(int(0)).x, cameraViewMatrix.element(int(1)).x, cameraViewMatrix.element(int(2)).x), U = vec3(cameraViewMatrix.element(int(0)).y, cameraViewMatrix.element(int(1)).y, cameraViewMatrix.element(int(2)).y);
      const show = smoothstep(ray.z, ray.z.mul(1.5).add(0.01), away);
      m.positionNode = Fn(() => { const p = P.add(R.mul(c.x).add(U.mul(c.y)).mul(size).mul(show)); positionPrevious.assign(p); return p; })();
      const blink = mix(float(1), smoothstep(-0.2, 0.5, sin(this.time.mul(2.6).add(ex.w.mul(40)))), step(0.002, ex.w));
      m.colorNode = vec3(0); m.roughnessNode = float(1); m.opacityNode = step(dot(c, c), 1); m.alphaTest = 0.5;
      // A car that comes towards us shows white, one that drives away red.
      const car = step(0.5, move.z), back = step(move.x.mul(cameraPosition.x.sub(P.x)).add(move.y.mul(cameraPosition.z.sub(P.z))), 0), tint = mix(vec3(1), mix(vec3(1, 0.86, 0.66), vec3(0.16, 0.008, 0.004), back), car);
      m.emissiveNode = ex.rgb.mul(ex.rgb).mul(tint).mul(pow(float(10), ray.y)).mul(pow(ray.x.div(size), 2)).mul(blink).mul(this.night);
      return m;
    });
  }

  /** What rays take for the glow of a material has to follow the time of day as well. */
  settle(): void {
    const city = this.made.get('city'); if (city) city.emissive.g = this.awake.value;
    for (const m of this.made.values()) { const own = (m.userData.lit ??= m.emissiveIntensity); const want = this.night.value || m.userData.always ? own : 0; if (m.emissiveIntensity !== want) m.emissiveIntensity = want; }
  }
  /** For whoever forgot an asset in the index. */
  need(id: string): void { if (!this.assets.has(id)) fail('place', `"${id}" is not loaded`, `add it to assets: ['${id}'] in game({ ... }).`); }
}
export { TSL };
