import { Group, type Matrix4 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { Random } from '../../core/random.ts';
import type { Flora } from './flora.ts';
import type { Mold } from './mold.ts';
import type { Palette } from './palette.ts';
import { ghosts, melted, pose, post, solidOnly } from './planting.ts';
import { litter, sticks, tuft } from './plants.ts';
import { pictureCard, Pictures } from './sow.ts';
import { isBranch } from './branches.ts';
import { bush, type Dress, openTree } from './crowns.ts';
import { grow, shadowTree, shapeTree, type Species, type Tree } from './trees.ts';

/**
 * Plants on somebody's ground: kinds of trees, shrubs and small things, put down one by one, drawn in one go, with trunks that
 * are solid and crowns that throw shade. Whoever extends it says how high the ground is.
 */
export abstract class Planter {
  readonly root = new Group();
  readonly rng: Random;
  abstract readonly flora: Flora; abstract readonly sheets: Palette; abstract readonly barks: Palette;
  readonly stems: { mold: Mold; at: Matrix4[] }[] = [];
  protected g: Game;
  protected made = new Map<string, number[]>();
  protected posts: { mold: Mold; at: Matrix4[] }[] = [];
  protected shapes = new Map<number, { trunk: Matrix4[]; crown: Matrix4[] | null }>();
  protected pictures: Pictures | null = null;
  /** How dark bark is against its photograph: trees in the open are streaked by rain. */
  protected dark = 0.42;
  private crowns: { mold: Mold; at: Matrix4[]; cover: number; color: number }[] = [];
  private pictured: { tree: Tree; look: { far: number; parts: any } }[] = [];
  protected constructor(g: Game, rng: Random) { this.g = g; this.rng = rng; }
  protected abstract y(x: number, z: number): number;
  protected abstract up(x: number, z: number): readonly [number, number, number];

  /** Individuals of a kind of tree. With `wear` they grow as in the open, `kind` says how: every leaf card to 12 m, fewer and larger ones to 48, a picture beyond. */
  trees(name: string, s: Species, n: number, far?: number[], wear?: Dress, solid = true): number[] { return this.kinds(name, n, far ?? (wear ? [12, 26, 48] : [36, 85]), s.bare ? 0x3a322a : /_fall/.test((wear?.foliage ?? s.leaf)[0] ?? '') ? 0x6b4c1e : 0x2b3a16, solid, (i) => { const seed = 77 + i * 13 + name.length * 31; return wear ? openTree(wear.foliage[0], s, s.h[0] + (s.h[1] - s.h[0]) * (n > 1 ? i / (n - 1) : 0.5), i + name.length, wear) : grow(s, seed); }); }
  /** Shrubs and pieces of hedge, leafy down to the ground. */
  bushes(name: string, o: Dress & { height: readonly [number, number]; wide: readonly [number, number]; solid?: boolean }, n = 4, far = [9, 32]): number[] { return this.kinds(name, n, far, /fall/.test(o.foliage[0]) ? 0x5e431c : 0x26351a, o.solid ?? false, (i) => { const k = n > 1 ? i / (n - 1) : 0.5; return bush(40 + i * 7 + name.length * 13, { ...o, height: o.height[0] + (o.height[1] - o.height[0]) * k, wide: o.wide[0] + (o.wide[1] - o.wide[0]) * ((i * 0.618 + 0.3) % 1) }); }, o.solid ? 0.12 : 0.4); }
  private kinds(name: string, n: number, far: number[], color: number, solid: boolean, make: (i: number) => Tree, give = 0): number[] {
    let ids = this.made.get(name);
    if (ids) return ids;
    this.made.set(name, (ids = [...Array(n)].map((_, i) => {
      const t = make(i), looks: { far: number; parts: any }[] = far.map((f, l) => ({ far: f, parts: shapeTree(t, l as 0, this.barks.layer, this.sheets.layer) })), last = { far: 900, parts: {} as any };
      looks.push(last); this.pictured.push({ tree: t, look: last });
      const k = this.flora.kind({ name, looks, radius: Math.max(t.height * 0.56, t.span * 1.3), middle: t.height / 2, soft: give ? { give, high: t.height, wide: t.span, sound: 'leaves' } : undefined }), sh = shadowTree(t), trunk: Matrix4[] = [], crown: Matrix4[] | null = sh.crown ? [] : null;
      this.stems.push({ mold: sh.trunk, at: trunk }); if (solid) this.posts.push({ mold: post(t.radius), at: trunk });
      if (sh.crown) this.crowns.push({ mold: sh.crown, at: crown!, cover: sh.cover, color });
      this.shapes.set(k, { trunk, crown }); return k;
    })));
    return ids;
  }
  tufts(sheet: string, o: { size: number; count: number; spread: number; far?: number; sway?: number; planes?: number }, n = 3): number[] { const id = `${sheet}${o.size}${o.count}`; let ids = this.made.get(id); if (!ids) this.made.set(id, (ids = [...Array(n)].map((_, i) => this.flora.kind({ name: sheet, looks: [{ parts: tuft(sheet, 20 + i, this.sheets.layer, { planes: 2, ...o }), far: (o.far ?? 45) * 0.35 }, { parts: tuft(sheet, 20 + i, this.sheets.layer, { ...o, size: o.size * 1.2, count: Math.max(1, o.count >> 1), planes: 2 }), far: o.far ?? 45 }], radius: o.size + o.spread, middle: o.size * 0.4, soft: { give: 1, high: o.size, wide: o.spread + o.size * 0.3, sound: /^twigs/.test(sheet) ? 'twigs' : isBranch(sheet) ? 'leaves' : 'grass' } })))); return ids; }
  leaves(kinds: readonly string[], count: number): number[] { const id = 'leaves' + kinds + count; let ids = this.made.get(id); if (!ids) this.made.set(id, (ids = [0, 1, 2, 3].map((i) => this.flora.kind({ name: 'leaves', looks: [{ parts: litter(kinds, 60 + i, this.sheets.layer, count), far: 9 }, { parts: litter(kinds, 60 + i, this.sheets.layer, Math.ceil(count * 0.4), 1.45), far: 30 }], radius: 1.1, middle: 0 })))); return ids; }
  twigs(): number[] { let ids = this.made.get('twigs'); if (!ids) this.made.set('twigs', (ids = [0, 1, 2].map((i) => this.flora.kind({ name: 'twigs', looks: [{ parts: sticks(40 + i, this.barks.layer, 5, this.barks.ids[0], 0.55), far: 22 }], radius: 1, middle: 0 })))); return ids; }
  driftwood(): number[] { let ids = this.made.get('drift'); if (!ids) this.made.set('drift', (ids = [0, 1].map((i) => this.flora.kind({ name: 'drift', looks: [{ parts: sticks(5 + i, this.barks.layer, 7, this.barks.ids[0], 2.4), far: 60 }], radius: 2.6, middle: 0.1 })))); return ids; }
  put(kind: number, x: number, z: number, size: number, o: { turn?: number; lean?: boolean; sink?: number; tint?: number; shade?: boolean } = {}): void {
    const r = this.rng, y = this.y(x, z) - (o.sink ?? 0.03), turn = o.turn ?? r.range(0, 6.283), up = o.lean ? this.up(x, z) : undefined;
    this.flora.add({ kind, x, y, z, turn, size, up, tint: (o.tint ?? 1) * r.range(0.8, 1.12) });
    const s = this.shapes.get(kind);
    if (s && o.shade !== false) { const m = pose(x, y, z, turn, size, up); s.trunk.push(m); s.crown?.push(m); }
  }
  /** Hands everything over: light and bodies get plain shapes, the camera gets the plants. */
  protected plant(cell = 60): void {
    const shade = new Group();
    for (const c of this.crowns) if (c.at.length) { const m = ghosts(c.mold, c.at, { color: c.color, cover: c.cover, thin: 0.5, name: 'crowns' }); m.userData.solid = false; shade.add(m); }
    for (const m of melted(this.stems.filter((s) => s.at.length), { color: 0x4a4034, cell, name: 'trunks' })) shade.add(m);
    const block = new Group(); for (const m of solidOnly(this.posts.filter((s) => s.at.length), cell)) block.add(m);
    this.root.add(shade, block); if (block.children.length) this.g.world.add(block, { solid: 'mesh', surface: 'wood' });
    if (this.pictured.length) { this.pictures = new Pictures(this.g, this.pictured.map((p) => p.tree), this.barks, this.sheets, this.dark); this.pictured.forEach((p, i) => { p.look.parts.picture = pictureCard(this.pictures!, i); }); }
    this.flora.commit(); const twig = this.sheets.ids.find((id) => /^(sprig_|twigs_)/.test(id)); if (twig) this.flora.brush?.face(this.sheets, twig);
    this.pictured = []; this.crowns = []; this.made.clear(); this.stems.length = this.posts.length = 0;
  }
}
