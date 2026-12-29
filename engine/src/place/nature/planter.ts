import { Group, Matrix4, type Object3D, type Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { Random } from '../../core/random.ts';
import { barrier, pieces } from './edge.ts';
import { FENCE, type FenceKind, fenceKinds, gate, panel } from './fences.ts';
import { carried, clearOf, type Flora, type Kind } from './flora.ts';
import type { P2 } from './ground.ts';
import { Mold } from './mold.ts';
import type { Palette } from './palette.ts';
import { type Crown, Crowns, melted, pose, post, solidOnly } from './planting.ts';
import { litter, sticks, tuft } from './plants.ts';
import { pictureCard, Pictures } from './sow.ts';
import { isBranch } from './branches.ts';
import type { Dress } from './crowns.ts';
import { looksOf, tree } from './looks.ts';
import type { Level } from './shaped.ts';
import { shadowTree, type Species, type Tree } from './trees.ts';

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
  /** Whose plants are being put down, where several share one set. */
  protected owner: number | undefined;
  /** How dark bark is against its photograph: trees in the open are streaked by rain. */
  protected dark = 0.42;
  private crowns: Crown[] = []; private shade: Crowns[] = [];
  /** The kinds of which one has been put down. */
  private readonly stand = new Set<number>();
  private pictured: { tree: Tree; kind: number; look: { far: number; parts: any }; /** The one before it. */ near: { parts: any } }[] = [];
  protected constructor(g: Game, rng: Random) { this.g = g; this.rng = rng; }
  protected abstract y(x: number, z: number): number;
  protected abstract up(x: number, z: number): readonly [number, number, number];

  /** Individuals of a kind of tree. With `wear` they grow as in the open, `kind` says how: every leaf card to 12 m, fewer and larger ones to 48, a picture beyond. */
  trees(name: string, s: Species, n: number, far?: number[], wear?: Dress, solid = true): number[] { return this.kinds(name, n, far ?? (wear ? [12, 26, 48] : [36, 85]), s.bare ? 0x3a322a : /_fall/.test((wear?.foliage ?? s.leaf)[0] ?? '') ? 0x6b4c1e : 0x2b3a16, solid, (i) => { const seed = 77 + i * 13 + name.length * 31; return wear ? tree('openTree', wear.foliage[0], s, s.h[0] + (s.h[1] - s.h[0]) * (n > 1 ? i / (n - 1) : 0.5), i + name.length, wear) : tree('grow', s, seed); }); }
  /** Shrubs and pieces of hedge, leafy down to the ground. */
  bushes(name: string, o: Dress & { height: readonly [number, number]; wide: readonly [number, number]; solid?: boolean }, n = 4, far = [9, 32]): number[] { return this.kinds(name, n, far, /fall/.test(o.foliage[0]) ? 0x5e431c : 0x26351a, o.solid ?? false, (i) => { const k = n > 1 ? i / (n - 1) : 0.5; return tree('bush', 40 + i * 7 + name.length * 13, { ...o, height: o.height[0] + (o.height[1] - o.height[0]) * k, wide: o.wide[0] + (o.wide[1] - o.wide[0]) * ((i * 0.618 + 0.3) % 1) }); }, o.solid ? 0.12 : 0.4); }
  private kinds(name: string, n: number, far: number[], color: number, solid: boolean, make: (i: number) => Tree, give = 0): number[] {
    let ids = this.made.get(name);
    if (ids) return ids;
    this.made.set(name, (ids = [...Array(n)].map((_, i) => {
      const t = make(i), looks: { far: number; parts: any }[] = looksOf(t, far.map((_, l) => l as Level), this.barks.layer, this.sheets.layer).map((parts, l) => ({ far: far[l], parts })), last = { far: 900, parts: {} as any };
      looks.push(last);
      const k = this.flora.kind({ name, looks, radius: Math.max(t.height * 0.56, t.span * 1.3), middle: t.height / 2, soft: give ? { give, high: t.height, wide: t.span, sound: 'leaves' } : undefined }), sh = shadowTree(t), trunk: Matrix4[] = [], crown: Matrix4[] | null = sh.crown ? [] : null;
      this.stems.push({ mold: sh.trunk, at: trunk }); if (solid) this.posts.push({ mold: post(t.radius), at: trunk });
      if (sh.crown) this.crowns.push({ mold: sh.crown, at: crown!, cover: sh.cover, thin: 0.5, color });
      this.pictured.push({ tree: t, kind: k, look: last, near: looks[looks.length - 2]! }); this.shapes.set(k, { trunk, crown }); return k;
    })));
    return ids;
  }
  tufts(sheet: string, o: { size: number; count: number; spread: number; far?: number; sway?: number; planes?: number }, n = 3): number[] { const id = `${sheet}${o.size}${o.count}`; let ids = this.made.get(id); if (!ids) this.made.set(id, (ids = [...Array(n)].map((_, i) => this.flora.kind({ name: sheet, looks: [{ parts: tuft(sheet, 20 + i, this.sheets.layer, { planes: 2, ...o }), far: (o.far ?? 45) * 0.35 }, { parts: tuft(sheet, 20 + i, this.sheets.layer, { ...o, size: o.size * 1.2, count: Math.max(1, o.count >> 1), planes: 2 }), far: o.far ?? 45 }], radius: o.size + o.spread, middle: o.size * 0.4, soft: { give: 1, high: o.size, wide: o.spread + o.size * 0.3, sound: /^twigs/.test(sheet) ? 'twigs' : isBranch(sheet) ? 'leaves' : 'grass' } })))); return ids; }
  leaves(kinds: readonly string[], count: number): number[] { const id = 'leaves' + kinds + count; let ids = this.made.get(id); if (!ids) this.made.set(id, (ids = [0, 1, 2, 3].map((i) => this.flora.kind({ name: 'leaves', looks: [{ parts: litter(kinds, 60 + i, this.sheets.layer, count), far: 9 }, { parts: litter(kinds, 60 + i, this.sheets.layer, Math.ceil(count * 0.4), 1.45), far: 30 }], radius: 1.1, middle: 0 })))); return ids; }
  twigs(): number[] { let ids = this.made.get('twigs'); if (!ids) this.made.set('twigs', (ids = [0, 1, 2].map((i) => this.flora.kind({ name: 'twigs', looks: [{ parts: sticks(40 + i, this.barks.layer, 5, this.barks.ids[0], 0.55), far: 22 }], radius: 1, middle: 0 })))); return ids; }
  driftwood(): number[] { let ids = this.made.get('drift'); if (!ids) this.made.set('drift', (ids = [0, 1].map((i) => this.flora.kind({ name: 'drift', looks: [{ parts: sticks(5 + i, this.barks.layer, 7, this.barks.ids[0], 2.4), far: 60 }], radius: 2.6, middle: 0.1 })))); return ids; }
  put(kind: number, x: number, z: number, size: number, o: { turn?: number; lean?: boolean; up?: readonly [number, number, number]; y?: number; sink?: number; tint?: number; shade?: boolean } = {}): void {
    const r = this.rng, y = (o.y ?? this.y(x, z)) - (o.sink ?? 0.03), turn = o.turn ?? r.range(0, 6.283), up = o.up ?? (o.lean ? this.up(x, z) : undefined);
    this.flora.add({ kind, x, y, z, turn, size, up, tint: (o.tint ?? 1) * r.range(0.8, 1.12), of: this.owner }); this.stand.add(kind);
    const s = this.shapes.get(kind);
    if (s && o.shade !== false) { const m = pose(x, y, z, turn, size, up); s.trunk.push(m); s.crown?.push(m); }
  }
  /**
   * A fence along a line, its gates shut where ways go through. Drawn, sorted out and shaded like plants; for cars and shots it is a low
   * wall. Left out where `free` says that somebody else's ground lies there: a road leads on.
   */
  fence(kind: FenceKind, line: readonly P2[], ways: readonly (readonly P2[])[], free: (x: number, z: number, room: number) => boolean, deepest = -Infinity): void {
    const f = fenceKinds(kind), add = (k: Kind, m: Mold) => { const id = this.flora.kind(k), at: Matrix4[] = []; this.stems.push({ mold: m, at }); this.shapes.set(id, { trunk: at, crown: null }); return id; }, some = f.pieces.map((k, i) => add(k, panel(kind, i + 1, 2))), shut = add(f.gate, gate(kind)), wall = new Mold();
    for (const { a, b, stretch, gate: door } of pieces(line, ways, FENCE[kind].long, FENCE[kind].gate)) {
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, ya = this.y(...a), yb = this.y(...b), l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, k = 1 / Math.hypot(1, (yb - ya) / l), rise = ((yb - ya) / l) * k; if (!free(x, z, 0.4) || !free(...a, 0.1)) continue;
      barrier(wall, a, b, (u, v) => this.y(u, v), Math.min(1.15, FENCE[kind].high));
      if (Math.min(ya, yb) > deepest) this.put(door ? shut : this.rng.pick(some), x, z, door ? 1 : stretch, { turn: Math.atan2(-dz, dx), y: (ya + yb) / 2, up: [-dx * rise, k, -dz * rise], sink: 0.02 });
    }
    if (wall.triangles) this.posts.push({ mold: wall, at: [new Matrix4()] });
  }
  /** What light and bodies meet of everything put down since the last time, under its owner: with him it goes. Positions are the world's, wherever he stands. */
  protected cast(owner: Object3D = this.root, cell = 60): void {
    const all = new Group(), block = new Group(), crowns = new Crowns(this.crowns.filter((c) => c.at.length)); this.shade.push(crowns); crowns.look(this.g.cam.position); all.add(crowns.root, block); owner.updateWorldMatrix(true, false); all.matrixAutoUpdate = false; all.matrix.copy(owner.matrixWorld).invert();
    for (const m of melted(this.stems.filter((s) => s.at.length), { color: 0x4a4034, cell, name: 'trunks' })) all.add(m);
    for (const m of solidOnly(this.posts.filter((s) => s.at.length), cell)) block.add(m);
    owner.add(all); if (block.children.length) this.g.world.add(block, { solid: 'mesh', surface: 'wood' });
    for (const s of [...this.stems, ...this.posts, ...this.crowns]) s.at.length = 0;
  }
  /** Everything has been put down: the camera gets the plants. */
  protected plant(): void {
    // Who stands nowhere needs no picture; and where there are more kinds than a card takes, the last ones stay models as far as one sees them.
    const all = this.pictured.filter((p) => this.stand.has(p.kind)), some = all.splice(0, Pictures.most(this.g)); for (const p of all) p.look.parts = p.near.parts;
    if (some.length) { this.pictures = new Pictures(this.g, some.map((p) => p.tree), this.barks, this.sheets, this.dark); some.forEach((p, i) => { p.look.parts.picture = pictureCard(this.pictures!, i); }); }
    this.flora.commit(); const twig = this.sheets.ids.find((id) => /^(sprig_|twigs_)/.test(id)); if (twig) this.flora.brush?.face(this.sheets, twig, this.root);
    this.pictured = []; this.stand.clear(); this.crowns = []; this.made.clear(); this.stems.length = this.posts.length = 0;
  }
  /** Once per picture. */
  protected frame(dt: number): void { this.flora?.frame(dt); for (const s of this.shade) s.look(this.g.cam.position); }
  /** Before each camera of a divided screen draws. */
  protected through(view: object, eye: Vector3): void { if (this.flora) clearOf(view, eye, carried(this.g, eye)); for (const s of this.shade) s.look(eye); }
  protected end(): void { this.flora?.end(); this.pictures?.dispose(); this.pictures = null; this.shade.length = 0; }
}
