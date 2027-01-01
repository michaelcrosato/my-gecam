import { CanvasTexture, Group, type Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, SRGBColorSpace, Vector3 } from 'three/webgpu';
import type { Built, Game } from '../../contract.ts';
import type { Random } from '../../core/random.ts';
import type { World } from '../../world/index.ts';
import type { Construction } from './assemble.ts';
import { cellOf, Look } from './look.ts';
import { Builder, type Rect, Solids, type V3 } from './mesh.ts';
import { drops, settle } from '../nature/presence.ts';
import { groundThere } from './surround.ts';
import { Mains } from './system.ts';
import { Things } from './things.ts';

export interface Open extends Construction { t: Things }
/** Something without rooms of its own: a street, a square, a yard. Same tools as inside a house. */
export function openAir(g: Game, where: string, at: Vector3, facing: number, rng: Random, age: number, draw: (c: Open) => void): Built & { root: Group; c: Open } {
  const look = new Look(g), root = new Group(), b = new Builder(), solids = new Solids(), zones = new Map<string, Object3D>(), spots: Record<string, V3> = {};
  root.name = where.replace('place.', ''); root.userData.furnished = true; root.position.copy(at); root.rotation.y = ((180 - facing) * Math.PI) / 180;
  settle(g, root); root.updateMatrixWorld(true);
  const zone = (name: string) => { let z = zones.get(name); if (!z) { zones.set(name, (z = new Group())); z.name = name; root.add(z); } return z; };
  const c: Open = { mains: new Mains('open air'), outer: [], ground: groundThere(g, at.x, at.y, at.z), g, root, b, solids, look, rng, plan: null as never, shell: null as never, zone, rooms: [], night: g.sky.night, spots, t: new Things(b, look, rng.fork('things'), age) };
  draw(c);
  for (const [name, group] of b.meshes()) { const z = zone(name); for (const m of [...group.children]) { z.add(m); if (name === 'terrain') g.world.add(m, { solid: 'mesh', surface: ((m as Mesh).material as any).userData.ground ?? 'grass' }); } }
  const hidden = new MeshBasicMaterial();
  for (const { surface, mesh } of solids.meshes(hidden)) { root.add(mesh); g.world.add(mesh, { solid: 'mesh', surface: surface as any }); }
  root.updateMatrixWorld(true); root.traverse((o) => { if ((o as Mesh).isMesh) o.matrixAutoUpdate = false; });
  const out: Record<string, Vector3> = {}; for (const [k, p] of Object.entries(spots)) out[k] = root.localToWorld(new Vector3(...p));
  (g.world as World).tied(root, () => drops(g, root));
  return { object: root, root, spots: out, contains: () => false, c };
}

/** Lettering for shops and signposts, painted into one picture and shared by every sign of a place. */
export class Signs {
  private canvas: OffscreenCanvas; private x: OffscreenCanvasRenderingContext2D; private row = 0; private list: { text: string; r: Rect }[] = [];
  readonly plain: MeshStandardMaterial; readonly lit: MeshStandardMaterial;
  constructor() {
    this.canvas = new OffscreenCanvas(1024, 1024); this.x = this.canvas.getContext('2d')!; this.x.fillStyle = '#d8d0bc'; this.x.fillRect(0, 0, 1024, 1024);
    const t = new CanvasTexture(this.canvas as any); t.flipY = false; t.colorSpace = SRGBColorSpace; t.anisotropy = 8; this.texture = t;
    this.plain = new MeshStandardMaterial({ map: t, roughness: 0.6 }); this.lit = new MeshStandardMaterial({ map: t, roughness: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 110 }); this.plain.name = 'signs'; this.lit.name = 'signs lit';
  }
  private texture: CanvasTexture<any>;
  /** Paints a sign and returns its place in the picture. `tall` writes letters below each other. */
  paint(text: string, ground: string, ink: string, style: 'block' | 'serif' | 'hand' = 'block', small = ''): Rect {
    const have = this.list.find((q) => q.text === text + ground);
    if (have) return have.r;
    const x = this.x, i = this.row++ % 32, W = 512, H = 64, px = (i % 2) * W, py = (i >> 1) * H, fonts = { block: '900 44px "Arial Black", "Helvetica Neue", Arial, sans-serif', serif: '700 46px Georgia, "Times New Roman", serif', hand: 'italic 700 46px "Brush Script MT", "Comic Sans MS", cursive' };
    x.save(); x.beginPath(); x.rect(px, py, W, H); x.clip(); x.fillStyle = ground; x.fillRect(px, py, W, H);
    for (let k = 0; k < 26; k++) { x.fillStyle = `rgba(${k % 2 ? '255,250,235' : '40,30,20'},0.05)`; const a = (k * 97) % W, b = (k * 53) % H; x.fillRect(px + a, py + b, 30 + ((k * 31) % 120), 2 + (k % 7)); }
    x.strokeStyle = ink; x.lineWidth = 2; x.strokeRect(px + 6, py + 6, W - 12, H - 12);
    x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = fonts[style]; const m = Math.min(1, (W - 40) / x.measureText(text).width); x.translate(px + W / 2, py + H * (small ? 0.42 : 0.53)); x.scale(m, 1); x.fillText(text, 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
    if (small) { x.font = '700 15px Arial, sans-serif'; x.fillText(small, px + W / 2, py + H * 0.82); }
    x.restore();
    this.texture.needsUpdate = true;
    const r: Rect = [(px + 1) / 1024, (py + 1) / 1024, (px + W - 1) / 1024, (py + H - 1) / 1024];
    this.list.push({ text: text + ground, r });
    return r;
  }
}
/** Loose paper, cans and leaves in gutters and corners. */
export function rubbish(c: Open, r: Random, n: number, at: () => [number, number, number]): void { const { b, t } = c; for (let i = 0; i < n; i++) { const [x, y, z] = at(), k = r.int(0, 4); b.at(x, y, z, r.range(0, 360), () => { if (k === 0) b.lying(t.sheet, 0, 0.003, 0, 0.28, 0.38, cellOf(0, 12, 6, 0)); else if (k < 3) t.dye(r.pick(['#d8d2c4', '#b8b0a0', '#a08a64']), (m) => b.sheet(m, 3, 3, (u, w) => [(u - 0.5) * 0.2, 0.01 + 0.02 * Math.sin(u * 5 + w * 3 + i), (0.5 - w) * 0.17]), true); else t.dye(r.pick(['#b02a22', '#c9c9c4', '#2a5ab0']), (m) => b.bar(m, [[-0.05, 0.03, 0], [0.05, 0.03, 0]], 0.03, 7)); }); } }
