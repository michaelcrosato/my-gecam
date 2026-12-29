import { BufferAttribute, BufferGeometry, Color, Group, type Material, Mesh, type MeshStandardNodeMaterial, Quaternion, Sphere, Vector3 } from 'three/webgpu';
import { kelvin } from '../../camera/electronics.ts';
import type { Game, Surface } from '../../contract.ts';
import { eyesOf, sightsOf } from '../../core/seats.ts';
import { Lamp } from '../../light/lamps.ts';
import { atOnce } from '../../core/aside.ts';
import { abide, drops, settle } from '../nature/presence.ts';
import type { RoadLine } from './line.ts';
import { awakeAt, Look } from './look.ts';
import { hue, Soup, type Spot } from './mesh.ts';

/** A lamp that could shine. Only those near the camera get a real Lamp. */
export interface LampSite {
  /** Distance along the road, for the order. */
  d: number;
  at: [number, number, number];
  /** Direction of the beam. */
  aim: [number, number, number];
  lm: number; kelvin: number;
  /** Beam in degrees and softness. */
  angle: number; soft: number; radius: number;
  flicker?: number;
  /** Burns by day as well: tunnels. */
  always?: boolean;
}

const Z = new Vector3(0, 0, -1), dir = new Vector3(), turn = new Quaternion();
/**
 * A long row of lamps, of which the ones around the camera are real. The same Lamp objects are used over and over in a ring, so that the light
 * passes find every lamp at the place in the list where it was in the last picture, and lamps fade in far ahead instead of popping up.
 */
export class LampRing {
  readonly lamps: Lamp[] = [];
  readonly sites: LampSite[];
  private tints: Color[] = [];
  private closed: boolean;
  private start = NaN;
  private on: boolean;
  constructor(parent: Group, sites: LampSite[], closed: boolean, count: number, on: boolean) {
    this.sites = sites.sort((a, b) => a.d - b.d); this.closed = closed; this.on = on;
    const seen = new Map<number, Color>();
    for (const s of this.sites) { let c = seen.get(s.kelvin); if (!c) seen.set(s.kelvin, (c = new Color().fromArray(kelvin(s.kelvin)))); this.tints.push(c); }
    for (let i = 0; i < Math.min(count, this.sites.length); i++) { const l = new Lamp({ kind: 'spot', lm: 1 }); l.matrixAutoUpdate = false; l.on = on; this.lamps.push(l); parent.add(l); }
  }
  set shining(on: boolean) { if (on !== this.on) { this.on = on; for (const l of this.lamps) l.on = on || !!l.userData.always; } }

  /**
   * `d` is where the camera is along the road. A quarter of the lamps stay behind it, for mirrors and for looking back. It belongs to the step and not to the
   * picture: people see by these lamps, and a run nobody films has to go like one that is filmed.
   */
  follow(d: number): void {
    const S = this.sites, M = S.length, N = this.lamps.length;
    if (!N) return;
    let lo = 0, hi = M;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (S[mid].d < d) lo = mid + 1; else hi = mid; }
    let from = lo - Math.round(N * 0.27);
    if (!this.closed || N >= M) from = Math.max(0, Math.min(M - N, from)); else if (Number.isFinite(this.start)) from += Math.round((this.start - from) / M) * M;
    const first = !Number.isFinite(this.start), was = this.start, wrap = (v: number, n: number) => ((v % n) + n) % n; if (from === was) return;
    for (let v = from; v < from + N; v++) if (first || v < was || v >= was + N) this.put(this.lamps[wrap(v, N)], wrap(v, M));
    this.start = from;
    // Towards both ends of the window they fade.
    const edge = N < M ? Math.max(2, N * 0.12) : 0;
    for (let v = from; v < from + N; v++) this.lamps[wrap(v, N)].level = edge ? Math.max(1e-5, Math.min(1, (Math.min(v - from, from + N - 1 - v) + 0.5) / edge)) : 1;
  }
  /** Several look at this road, each from a place of his own, and each has a ring round him. Where two of them reach the same lamp of the road, the one in which it burns brighter has it. */
  static share(rings: readonly LampRing[]): void {
    if (rings.length < 2) return; const best = new Map<number, Lamp>();
    for (const r of rings) { const N = r.lamps.length, M = r.sites.length; for (let v = r.start; v < r.start + N; v++) { const l = r.lamps[((v % N) + N) % N]!, i = ((v % M) + M) % M, had = best.get(i); l.on = r.on || !!l.userData.always; if (!had) best.set(i, l); else if (l.level > had.level) { had.on = false; best.set(i, l); } else l.on = false; } }
  }
  private put(l: Lamp, i: number): void {
    const s = this.sites[i];
    l.position.set(s.at[0], s.at[1], s.at[2]); l.quaternion.copy(turn.setFromUnitVectors(Z, dir.set(s.aim[0], s.aim[1], s.aim[2]).normalize()));
    l.lm = s.lm; l.angle = s.angle; l.soft = s.soft; l.radius = s.radius; l.tint.copy(this.tints[i]); l.flicker = s.flicker ?? 0; l.userData.always = s.always; l.on = this.on || !!s.always;
    l.updateMatrix(); l.updateWorldMatrix(true, false);
  }
}

/** Points of light that are seen from far away. */
export class Glints {
  private p: number[] = []; private r: number[] = []; private e: number[] = []; private m: number[] = [];
  /** `nits` of the glowing part, `radius` in metres, `near`: closer than this the real thing is there. `blink` 0 steady, else its phase. */
  add(x: number, y: number, z: number, hex: number, nits: number, radius: number, near = 0, blink = 0): void { this.p.push(x, y, z); this.r.push(radius, Math.log10(nits), near); this.e.push(hue(hex, blink)); this.m.push(0, 0, 0, 0); }
  /** The lamps of a car that drives `length` metres that way and starts again: in a row of them, spaced by that length, traffic flows without end. */
  car(x: number, y: number, z: number, dx: number, dz: number, length: number, speed: number): void { this.add(x, y, z, 0xffffff, 9000, 0.22, 20); this.m.splice(-4, 4, dx, dz, length, speed); }
  get count(): number { return this.e.length; }
  mesh(look: Look): Mesh | null {
    const n = this.e.length;
    if (!n) return null;
    const pos = new Float32Array(n * 12), ray = new Float32Array(n * 12), uv = new Float32Array(n * 8), move = new Float32Array(n * 16), ex = new Uint32Array(n * 4), nor = new Int16Array(n * 16), ix = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) { for (let j = 0; j < 3; j++) { pos[(i * 4 + k) * 3 + j] = this.p[i * 3 + j]; ray[(i * 4 + k) * 3 + j] = this.r[i * 3 + j]; } for (let j = 0; j < 4; j++) move[(i * 4 + k) * 4 + j] = this.m[i * 4 + j]; uv[(i * 4 + k) * 2] = k === 1 || k === 2 ? 1 : 0; uv[(i * 4 + k) * 2 + 1] = k > 1 ? 1 : 0; ex[i * 4 + k] = this.e[i]; nor[(i * 4 + k) * 4 + 1] = 32767; }
      ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 4, true)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('ray', new BufferAttribute(ray, 3)); g.setAttribute('travel', new BufferAttribute(move, 4)); g.setAttribute('ex', new BufferAttribute(new Uint8Array(ex.buffer), 4, true));
    g.setIndex(new BufferAttribute(ix, 1));
    g.boundingSphere = new Sphere(new Vector3(), 1e6);
    const m = new Mesh(g, look.glints());
    m.frustumCulled = false; m.matrixAutoUpdate = false; m.userData.rays = false; m.userData.solid = false; m.name = 'far lamps';
    return m;
  }
}

/** One piece of road with everything beside it: a handful of meshes, one per material. */
/** Metres of road that share the meshes of rare materials. */
const WIDE = 2400;

export class Section {
  readonly from: number;
  readonly to: number;
  /** For patches and cracks: no two pieces are worn alike. Goes into extra b and a of the road surface. */
  readonly number: number;
  readonly group = new Group();
  /** Paint, bolts, wires, grass: gone long before the road itself is. */
  readonly small = new Group();
  private soups = new Map<string, { material: Material; soup: Soup; rays: boolean }>();
  /** Triangles that stop cars and people; never drawn. */
  readonly hull = new Map<Surface, Soup>();
  readonly ball = new Sphere();
  /** Hills and other things that are seen from far away are never switched off. */
  far = false;
  readonly look: Look;
  /** The longer stretch with which this one shares its signs, lamps and facades. */
  wide: Section | null = null;
  constructor(from: number, to: number, number: number, look: Look) { this.from = from; this.to = to; this.number = number; this.look = look; this.ball.makeEmpty(); this.small.matrixAutoUpdate = false; }
  soup(material: Material, rays = true): Soup {
    if (this.wide && material.userData.sparse) return this.wide.soup(material, rays);
    const k = material.uuid + rays; let s = this.soups.get(k);
    if (!s) this.soups.set(k, (s = { material, soup: new Soup(), rays }));
    return s.soup;
  }
  solid(surface: Surface): Soup { let s = this.hull.get(surface); if (!s) this.hull.set(surface, (s = new Soup())); return s; }
  /** What is drawn here is massive: an unseen box around it that nobody drives or walks through. */
  block(p: Spot, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, surface: Surface = 'metal'): void { this.solid(surface).box(p, x0, y0, z0, x1, y1, z1, 0, 'D'); }
  finish(): number {
    let n = 0;
    for (const { material, soup, rays } of this.soups.values()) {
      if (!soup.used) continue;
      const m = new Mesh(soup.geometry(), material);
      m.name = material.name; m.matrixAutoUpdate = false; m.userData.solid = false;
      if (!rays) m.userData.rays = false;
      (rays ? this.group : this.small).add(m); this.ball.union(m.geometry.boundingSphere!); n += soup.triangles;
    }
    this.soups.clear();
    if (this.small.children.length) this.group.add(this.small);
    return n;
  }
}

/** Everything a generated road is made of, and what keeps it cheap: far pieces are switched off, lamps wander with the camera. */
export class Works {
  readonly object = new Group();
  readonly look: Look;
  readonly sections: Section[] = [];
  readonly lamps: LampSite[] = [];
  readonly glints = new Glints();
  /** Called once per picture, after the camera has moved. */
  readonly each: ((eye: Vector3, dt: number) => void)[] = [];
  /** Metres from the camera at which a piece of road is switched off. */
  reach = 1500;
  /** The same for small things. */
  smallReach = 520;
  /** How many real lamps at once. */
  lampCount = 104;
  triangles = 0;
  private g: Game;
  private static count = 0;
  private pictures = 0;
  constructor(g: Game, name: string) { this.g = g; this.look = Look.of(g); this.object.name = name; this.object.matrixAutoUpdate = false; }

  private patches: { mesh: Mesh; reach: number }[] = [];
  /** Something that is not tied to one piece of road, shown up to `reach` metres away. */
  scatter(mesh: Mesh, reach: number): void { mesh.frustumCulled = false; this.patches.push({ mesh, reach }); this.object.add(mesh); }

  /** One more piece after everything else is finished, such as scaffolds for cameras that had to see the rest first. */
  late(fill: (s: Section) => void): void { const s = new Section(0, 0, 0, this.look); fill(s); s.far = true; this.harden(s); this.triangles += s.finish(); s.group.traverse((o) => { o.matrixAutoUpdate = false; o.frustumCulled = false; }); this.sections.push(s); this.object.add(s.group); }
  /** Puts what is solid about a piece into the world. */
  private harden(s: Section): void { for (const [surface, soup] of s.hull) if (soup.used) { const h = new Mesh(soup.geometry(), new Hull()); h.visible = false; h.name = 'solid'; this.object.add(h); this.g.world.add(h, { solid: 'mesh', surface }); } s.hull.clear(); }
  /** The piece of road at a distance along the line. */
  pieceAt(d: number): Section { return this.sections.find((s) => s.number > 0 && s.to > s.from && d >= s.from && d <= s.to) ?? this.sections[0]; }
  private pieces = 0;
  private wides = new Map<number, Section>();
  section(from: number, to: number): Section {
    const s = new Section(from, to, ++this.pieces, this.look); this.sections.push(s);
    if (to > from) { const k = Math.floor((from + to) / 2 / WIDE); let w = this.wides.get(k); if (!w) { w = new Section(k * WIDE, (k + 1) * WIDE, 0, this.look); this.wides.set(k, w); this.sections.push(w); } s.wide = w; }
    return s;
  }

  /** Turns everything collected into meshes, puts them into the world and starts looking after them. `line` gives lamps their order. */
  finish(line: RoadLine | null): void { atOnce(this.finishing(line)); }
  *finishing(line: RoadLine | null): Generator<unknown, void, void> {
    const g = this.g, { object, look } = this, used = new Set<Material>();
    for (const s of this.sections) {
      yield; this.triangles += s.finish();
      // Drawn once wherever the camera looks, so that nothing has to be prepared while driving.
      s.group.traverse((o) => { if ((o as Mesh).isMesh) { used.add((o as Mesh).material as Material); o.frustumCulled = false; } });
      s.group.matrixAutoUpdate = false;
      object.add(s.group);
      this.harden(s);
    }
    for (const p of this.patches) used.add(p.mesh.material as Material); yield;
    const far = this.glints.mesh(look);
    if (far) { object.add(far); used.add(far.material as Material); }
    const ring = new LampRing(object, this.lamps, !!line?.closed, this.lampCount, g.sky.night), rings = [ring];
    // One speck of every material right from the start: a shader that is first needed at 280 km/h would stop the picture.
    const specks = new Group();
    for (const m of used) if (m.name !== 'glints') { const s = new Soup(); s.tri(s.vert(0, -900, 0, 0, 1, 0, 0, 0, 0), s.vert(0.01, -900, 0, 0, 1, 0, 1, 0, 0), s.vert(0, -900, 0.01, 0, 1, 0, 0, 1, 0)); const x = new Mesh(s.geometry(), m); x.frustumCulled = false; x.userData.rays = false; x.userData.solid = false; specks.add(x); }
    object.add(specks);
    settle(g, object); ring.follow(0);
    let night = g.sky.night, shown = night, awake = look.awake.value, clock = '', check = 0;
    // It works as long as the place can be seen, and stops for good when somebody takes it out of the world.
    abide(g, `${object.name} ${++Works.count}`, object, {
      end() { object.traverse((o) => { const { geometry } = o as Mesh; if (geometry && !geometry.userData.shared) geometry.dispose(); }); drops(g, object); }, // the trees of another road are of the same shapes
      step: (dt: number) => {
        const eyes = eyesOf(g); while (rings.length < eyes.length) rings.push(new LampRing(object, this.lamps, !!line?.closed, eyes.length > 2 ? Math.round(this.lampCount * 0.6) : this.lampCount, night));
        const time = g.sky.time, at = time.slice(0, 16); if (at !== clock || (check -= dt) <= 0) { clock = at; check = 1; night = g.sky.night; awake = awakeAt(time); for (const r of rings) r.shining = night; }
        rings.forEach((r, i) => r.follow(line ? line.nearest(eyes[i]!.position).distance : 0)); LampRing.share(rings);
      },
      frame: (dt: number) => {
        const eye = g.engine.eye.position, eyes = sightsOf(g).map((s) => s.eye.position), off = (c: { x: number; z: number }): number => { let d = Infinity; for (const e of eyes) d = Math.min(d, Math.hypot(c.x - e.x, c.z - e.z)); return d; };
        this.pictures++;
        if (this.pictures === 5) { if (far) far.visible = night; specks.removeFromParent(); for (const s of this.sections) s.group.traverse((o) => { o.frustumCulled = true; }); for (const p of this.patches) p.mesh.frustumCulled = true; }
        if (night !== shown || awake !== look.awake.value) { shown = night; if (far) far.visible = night; look.dusk(night, awake); }
        look.time.value = g.time;
        // Everything is shown for the first pictures, so that the graphics card has it all before the game starts.
        if (this.pictures > 4) for (const s of this.sections) { if (s.far) continue; const b = s.ball, d = off(b.center) - b.radius, on = s.group.visible ? d < this.reach + 120 : d < this.reach, fine = s.small.visible ? d < this.smallReach + 60 : d < this.smallReach; if (on !== s.group.visible) s.group.visible = on; if (fine !== s.small.visible) s.small.visible = fine; }
        if (this.pictures > 4) for (const { mesh, reach } of this.patches) { const b = ((mesh as any).boundingSphere ?? mesh.geometry.boundingSphere) as Sphere, d = off(b.center) - b.radius, on = mesh.visible ? d < reach + 30 : d < reach; if (on !== mesh.visible) mesh.visible = on; }
        for (const f of this.each) f(eye, dt);
      },
    }, 11); // after the camera has moved
  }
}
/** Stands for a material where nothing is drawn. */
class Hull extends (class { readonly isMaterial = true; transparent = false; userData: Record<string, unknown> = {}; } as unknown as { new (): MeshStandardNodeMaterial }) {}
