import { type Material, MeshStandardMaterial, MeshStandardNodeMaterial, type Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game } from '../../contract.ts';
import type { Assets } from '../../core/assets.ts';
import type { Random } from '../../core/random.ts';
import type { Surface } from '../../render/materials.ts';
import type { Flat, Prefab, Tile } from '../../props/load.ts';
import type { Rect } from './mesh.ts';
import { wrapTexture } from '../../render/interop.ts';

const { texture, uv, vec3, vec4, float, normalWorld, materialColor, materialRoughness, materialReference, mix, clamp, vec2, positionWorld, smoothstep, sin, normalViewGeometry, varying, positionGeometry, normalGeometry } = TSL as any;
export interface Finish { tint?: string | number; metres?: number; rough?: number; /** 0 new .. 1 neglected for decades. */ age?: number; surface?: Surface; twoSided?: boolean; metal?: number; glow?: number; /** Not shared with whoever else wants the same: something that is switched off by itself. */ own?: string }

/** Blocks of the printed household sheet and how each is divided. */
const BLOCKS = { food: [0, 0, 4, 4], cans: [1, 0, 4, 4], covers: [2, 0, 4, 4], papers: [0, 1, 4, 3], paintings: [1, 1, 4, 3], cloth: [2, 1, 3, 3] } as const;
export type Block = keyof typeof BLOCKS;
/** Where picture `i` of a block lies on the sheet, slightly inside its edges. */
export function onSheet(block: Block, i: number, inset = 0.03): Rect {
  const [bx, by, c, r] = BLOCKS[block], x = i % c, y = Math.floor(i / c) % r, w = 1 / 3 / c, h = 1 / 2 / r;
  return [bx / 3 + (x + inset) * w, by / 2 + (y + inset) * h, bx / 3 + (x + 1 - inset) * w, by / 2 + (y + 1 - inset) * h];
}
export const cellOf = (i: number, cols: number, rows: number, inset = 0.02): Rect => { const x = i % cols, y = Math.floor(i / cols) % rows; return [(x + inset) / cols, (y + inset) / rows, (x + 1 - inset) / cols, (y + 1 - inset) / rows]; };

/** Where hands and feet go: round a handle, round a switch, along a skirting, at the foot of a door; a trodden path, a worn stair, dust over something hot, hands along a wall; runs, dirt along an edge, where a picture hung, rings of cups. */
const MARKS = ['handle', 'switch', 'scuffs', 'kicks', 'path', 'stair', 'dust', 'hands', 'runs', 'edge', 'ghost', 'rings'] as const;
export type Mark = (typeof MARKS)[number];
const made = new WeakMap<Assets, Map<string, Material>>(), ageing = new WeakMap<Assets, { color: any; rough: any }>();
/** Average linear colours of the mown lawn picture and of the drawn blades, which are only used for their light and dark. */
const LAWN = [0.133, 0.235, 0.0216], BLADE = [0.258, 0.197, 0.104];

/** Materials for buildings: library tiles with age on them, paints, prints and stains. Made once and shared by every run. */
export class Look {
  readonly assets: Assets;
  private made: Map<string, Material>;
  private sky: GPUTexture;
  constructor(g: Game) {
    this.sky = g.engine.sky.map;
    this.assets = (g as any).assets;
    let m = made.get(this.assets);
    if (!m) made.set(this.assets, (m = new Map()));
    this.made = m;
  }
  has(id: string): boolean { return !!this.assets.source.items[id] ? this.assets.has(id) : !!this.assets.knows?.(id); }
  prefab(id: string): Prefab { return this.assets.get<Prefab>(id, 'model', 'place'); }
  /** One of the list; a packed game holds only what its test run used, so fall back to whatever is there. */
  pick(ids: readonly string[], rng: Random): string | null {
    const i = Math.floor(rng.next() * ids.length);
    for (let k = 0; k < ids.length; k++) { const id = ids[(i + k) % ids.length]; if (this.has(id)) return id; }
    return null;
  }
  /** The same, where '' in the list means plain paint. */
  pick2(ids: readonly string[], rng: Random): string | null { const i = Math.floor(rng.next() * ids.length); return ids[i] === '' ? null : this.has(ids[i]) ? ids[i] : this.pick(ids.filter(Boolean), rng); }
  private once<T extends Material>(key: string, make: () => T): T {
    let m = this.made.get(key);
    if (!m) { m = make(); m.name ||= key.split('|')[0]; this.made.set(key, m); }
    return m as T;
  }

  /** Blotches, runs and specks multiply the colour; the same nodes serve every material, so they share one shader. */
  private age(): { color: any; rough: any } | null {
    let a = ageing.get(this.assets);
    if (!a && this.has('grime')) {
      const map = this.assets.get<Tile>('grime').material.map!, k = materialReference('grimeScale', 'float'), amount = materialReference('grime', 'float'), near = texture(map, uv().mul(k)).rgb.pow(0.4545).sub(0.5), far = texture(map, uv().mul(k).mul(0.23).add(0.37)).r.pow(0.4545).sub(0.5);
      const wall = float(1).sub(normalWorld.y.abs()), f = clamp(float(1).add(amount.mul(near.r.mul(0.5).add(far.mul(0.8)).add(near.b.mul(0.3)).add(near.g.mul(wall).mul(amount).mul(0.34)).sub(0.08))), 0.2, 1.2);
      a = { color: vec4(materialColor.rgb.mul(f).mul(mix(vec3(1, 0.93, 0.8), vec3(1, 1, 1), clamp(f, 0, 1))), 1), rough: clamp(materialRoughness.add(near.r.mul(amount).mul(0.3)), 0.03, 1) };
      ageing.set(this.assets, a);
    }
    return a ?? null;
  }
  private finish(m: MeshStandardNodeMaterial, o: Finish, metres: number): MeshStandardNodeMaterial {
    if (o.tint !== undefined) m.color.set(o.tint);
    if (o.rough !== undefined) m.roughness = o.rough;
    if (o.metal !== undefined) m.metalness = o.metal;
    if (o.twoSided) m.side = 2;
    m.vertexColors = true;
    m.userData.metres = metres;
    if (o.surface) m.userData.surface = { ...m.userData.surface, ...o.surface };
    if (o.glow) { m.emissive.set(o.tint ?? 0xffffff); m.emissiveIntensity = o.glow; }
    const a = o.age ? this.age() : null;
    if (a) { (m as any).grime = o.age; (m as any).grimeScale = metres / 4; m.colorNode = a.color; m.roughnessNode = a.rough; }
    return m;
  }
  /**
   * Colour of a lawn at a place in the world, the same for the ground and for the blades on it: lush and pale areas some metres wide,
   * straw where it dried out, bare earth in the middle of that, dark clover, and the lanes of the mower. `dry` 0 watered .. 1 burnt.
   */
  private soil(dry: number): any {
    const map = this.assets.get<Tile>('grime').material.map!, P = positionWorld.xz, at = (metres: number, turn: number, off: number) => { const c = Math.cos(turn), s = Math.sin(turn); return texture(map, vec2(P.x.mul(c).sub(P.y.mul(s)), P.x.mul(s).add(P.y.mul(c))).div(metres).add(off)).rgb.pow(0.4545).sub(0.5); };
    const big = at(17, 0.4, 0.13), mid = at(6.3, 1.25, 0.57), small = at(2.3, 2.1, 0.31), herb = at(4.1, 0.8, 0.77), t = big.r.mul(0.95).add(mid.r.mul(0.8)).add((dry - 0.5) * 0.34);
    const lush = vec3(0.052, 0.094, 0.021), pale = vec3(0.118, 0.149, 0.039), straw = vec3(0.268, 0.206, 0.098), earth = vec3(0.112, 0.081, 0.05), clover = vec3(0.04, 0.088, 0.03);
    let c = mix(lush, pale, clamp(big.r.mul(1.5).add(mid.r).add(small.r.mul(0.5)).add(0.42 + dry * 0.3), 0, 1));
    c = mix(c, clover, smoothstep(0.13, 0.24, herb.r).mul(0.62));
    c = mix(c, straw, smoothstep(0.06, 0.36, t.add(small.r.mul(0.35))).mul(0.4 + dry * 0.5));
    c = mix(c, earth, smoothstep(0.24, 0.42, t.add(small.r.mul(0.5))).mul(0.62));
    const lane = clamp(sin(P.x.mul(0.35).add(P.y.mul(0.94)).mul(6.283 / 1.08).add(big.r.mul(2.2))).mul(2.4), -1, 1);
    return c.mul(float(1).add(lane.mul(0.075)).add(small.b.mul(0.3)));
  }
  /** A plain material with a patterned fabric on it, laid on from three sides; folds and shade of the original stay. */
  covered(from: MeshStandardMaterial, fabric: string): MeshStandardMaterial {
    return this.once(`${from.uuid}|${fabric}`, () => {
      const t = this.assets.get<Tile>(fabric, 'material', 'place'), map = t.material.map!, k = 1 / (t.metres || 1), P = positionGeometry.mul(k), N = normalGeometry.abs().pow(4), w = N.div(N.x.add(N.y).add(N.z)), m = new MeshStandardNodeMaterial();
      const cloth = texture(map, P.zy).rgb.mul(w.x).add(texture(map, P.xz).rgb.mul(w.y)).add(texture(map, P.xy).rgb.mul(w.z)), shade = from.map ? texture(from.map, uv()).g.div(0.5).clamp(0.45, 1.5) : float(1);
      m.map = map; m.normalMap = from.normalMap; m.normalScale.copy(from.normalScale); m.roughness = 0.92; m.colorNode = vec4(cloth.mul(shade), 1); m.userData = { ...from.userData, surface: { sheen: 0.3 } };
      return m as Material;
    }) as unknown as MeshStandardMaterial;
  }
  /** Ground of a lawn. */
  lawn(dry: number): MeshStandardMaterial {
    return this.once(`lawn|${dry}`, () => {
      if (!this.has('lawn_mown') || !this.has('grime')) return new MeshStandardMaterial({ color: '#4a5a30', roughness: 1, vertexColors: true }) as Material;
      const t = this.assets.get<Tile>('lawn_mown', 'material', 'place'), s = t.material, m = new MeshStandardNodeMaterial(), near = texture(s.map!, uv()).rgb, far = texture(s.map!, uv().mul(0.31).add(0.2)).rgb, k = near.g.div(LAWN[1]).pow(1.9).mul(far.g.div(LAWN[1]).pow(1.3));
      m.map = s.map; m.normalMap = s.normalMap; m.normalScale.copy(s.normalScale).multiplyScalar(1.5); m.roughness = 1; m.vertexColors = true; m.color.setRGB(0.1 / LAWN[0], 0.115 / LAWN[1], 0.034 / LAWN[2]); // what bounced light sees
      m.colorNode = vec4(this.soil(dry).mul(clamp(k, 0.35, 1.9)), 1); m.userData = { ...s.userData, metres: t.metres, turf: () => this.soil(dry) }; // blades strewn on it take the colour of their place
      return m as Material;
    }) as unknown as MeshStandardMaterial;
  }
  /** Blades standing on it: their picture gives light and dark, the ground its colour. */
  blades(dry: number): Material {
    return this.once(`blades|${dry}`, () => {
      const map = this.flat('sheet_lawn').color, t = texture(map, uv()), m = new MeshStandardNodeMaterial({ alphaTest: 0.42, roughness: 0.85 });
      m.map = map; m.vertexColors = true; m.colorNode = vec4(this.soil(dry).mul(t.rgb.div(vec3(...BLADE)).mul(0.62).add(0.42)).mul(1.1), t.a); m.normalNode = normalViewGeometry;
      m.userData = { cover: 0.4, rays: false, surface: { thin: 0.5 } };
      return m as Material;
    });
  }
  /** Fallen leaves and flowers on it. */
  lawnThings(): Material { return this.once('lawn things', () => { const m = new MeshStandardNodeMaterial({ map: this.flat('sheet_lawn').color, roughness: 0.8, alphaTest: 0.45, side: 2, vertexColors: true }); m.normalNode = normalViewGeometry; m.userData = { cover: 0.45, rays: false, surface: { thin: 0.5 } }; return m as Material; }); }
  /** A tiling library material. */
  tile(id: string, o: Finish = {}): MeshStandardMaterial {
    return this.once(`${id}|${JSON.stringify(o)}`, () => {
      const t = this.assets.get<Tile>(id, 'material', 'place'), s = t.material, m = new MeshStandardNodeMaterial();
      m.map = s.map; m.normalMap = s.normalMap; m.normalScale.copy(s.normalScale); m.roughnessMap = s.roughnessMap; m.roughness = s.roughness; m.metalness = s.metalness; m.metalnessMap = s.metalnessMap; m.color.copy(s.color);
      m.userData = { ...s.userData };
      return this.finish(m, o, o.metres ?? t.metres);
    }) as unknown as MeshStandardMaterial;
  }
  /** Plain paint, plastic, enamel, metal. */
  paint(color: string | number, o: Finish = {}): MeshStandardMaterial {
    return this.once(`paint ${color}|${JSON.stringify(o)}`, () => this.finish(new MeshStandardNodeMaterial({ roughness: 0.6 }), { ...o, tint: color }, o.metres ?? 1)) as unknown as MeshStandardMaterial;
  }
  /** White, to be coloured corner by corner with Builder.tint: thousands of small things in one mesh. */
  get gloss(): MeshStandardMaterial { return this.paint('#ffffff', { rough: 0.28 }); }
  get matt(): MeshStandardMaterial { return this.paint('#ffffff', { rough: 0.85 }); }
  get chrome(): MeshStandardMaterial { return this.paint('#c9ccd0', { rough: 0.16, metal: 1 }); }
  get brass(): MeshStandardMaterial { return this.paint('#b8924a', { rough: 0.3, metal: 1 }); }
  get steel(): MeshStandardMaterial { return this.paint('#8d9196', { rough: 0.38, metal: 1 }); }
  get mirror(): MeshStandardMaterial { return this.paint('#dfe4e6', { rough: 0.02, metal: 1 }); }
  /** A window pane; `dirt` 0..1. */
  glass(dirt = 0.15): MeshStandardMaterial { return this.once(`glass ${dirt}`, () => { const m = new MeshStandardMaterial({ color: '#f1f6f4', roughness: 0.04 + dirt * 0.5 }); m.userData.glass = true; m.userData.ground = 'glass'; return m; }); }

  flat(id: string): { color: Texture; glow: Texture | null; nits: number } { return this.assets.get<Flat>(id, 'picture', 'place'); }
  /** Printed sheet or photograph, opaque. */
  print(id: string, o: { rough?: number; glow?: number | boolean; /** Colour of the light behind it. */ light?: string } = {}): MeshStandardMaterial {
    return this.once(`${id}|print|${JSON.stringify(o)}`, () => {
      const f = this.flat(id), m = new MeshStandardMaterial({ map: f.color, roughness: o.rough ?? 0.7, vertexColors: true });
      if (o.glow) { m.emissiveMap = f.glow ?? f.color; m.emissive.set(o.light ?? 0xffffff); m.emissiveIntensity = typeof o.glow === 'number' ? o.glow : f.nits; }
      return m;
    });
  }
  /** The picture of a television: dark glass that shows it only while it glows. `own` tells one set from another. */
  screen(id: string, own: string): MeshStandardMaterial { return this.once(`${id}|screen|${own}`, () => { const m = new MeshStandardMaterial({ color: '#0b0d0e', roughness: 0.2, vertexColors: true, emissiveMap: this.flat(id).color, emissive: 0xffffff }); m.userData.surface = { lamp: true }; return m; }); }
  /** Stains, prints of hands, graffiti: soft marks lying on something else. */
  marks(id: string): MeshStandardMaterial {
    return this.once(`${id}|marks`, () => { const m = new MeshStandardMaterial({ map: this.flat(id).color, roughness: 0.92, alphaHash: true, vertexColors: true }); m.userData.decal = true; return m; });
  }
  /** Marks that use leaves (library/make/materials/wear.py), by name: the material and where they are on its sheet. Null in a game that was packed without them. */
  worn(mark: Mark): { material: MeshStandardMaterial; at: Rect } | null { return this.has('sheet_wear') ? { material: this.marks('sheet_wear'), at: cellOf(MARKS.indexOf(mark), 4, 3, 0.012) } : null; }
  /** Coats, heaps of clothes, litter: solid shapes with a cut edge. */
  cut(id: string, o: { decal?: boolean } = {}): MeshStandardMaterial {
    return this.once(`${id}|cut|${!!o.decal}`, () => { const m = new MeshStandardNodeMaterial({ map: this.flat(id).color, roughness: 0.95, alphaTest: 0.5, side: 2, vertexColors: true }); if (id === 'sheet_garden') { // crowns are lit as a whole, not leaf by leaf
        m.normalNode = normalViewGeometry;
      }
      m.userData.cover = id === 'sheet_garden' ? 0.32 : 0.7; if (id === 'sheet_garden') { m.userData.surface = { thin: 0.6 }; m.color.set('#fff6dc'); } m.userData.decal = !!o.decal; return m as Material; }) as unknown as MeshStandardMaterial;
  }
  /** Curtains and shades: light comes through and makes them glow. `net` can be seen through. */
  cloth(id: string | null, o: Finish & { lets?: number; thin?: number; net?: boolean } = {}): MeshStandardMaterial {
    return this.once(`cloth ${id}|${JSON.stringify(o)}`, () => {
      const { lets = 0.05, thin = 0.45, net, ...f } = o, t = id && this.has(id) ? this.assets.get<Tile>(id, 'material', 'place') : null, m = new MeshStandardNodeMaterial({ roughness: 0.95 });
      if (t) { m.map = t.material.map; m.normalMap = t.material.normalMap; m.color.copy(t.material.color); }
      this.finish(m, { ...f, tint: f.tint ?? (t ? undefined : '#d9d0ba'), twoSided: true, surface: { thin, lets, sheen: 0.3, ...f.surface } }, f.metres ?? t?.metres ?? 1);
      m.userData.ground = 'cloth';
      if (net) { m.alphaHash = true; m.opacity = 0.62; }
      return m;
    }) as unknown as MeshStandardMaterial;
  }
}
