import { Box3, type BufferGeometry, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, Vector2, Vector3 } from 'three/webgpu';
import type { Area, Collider, Facing, Game, Place, PropsPart } from '../contract.ts';
import type { Assets } from '../core/assets.ts';
import { fail, options } from '../core/errors.ts';
import { numbered } from '../core/link.ts';
import type { World } from '../world/index.ts';
import { LOOSE } from '../world/loose.ts';
import { type Flat, type Prefab, registerLoaders, type Tile } from './load.ts';
import { alive, benchFor, registerMade, says, shaped } from './made.ts';
import { type Opening, Openings, type OpensOptions } from './opens.ts';
import { StationSign } from './station.ts';
registerLoaders(); registerMade();

/** Library models, many or one, and photographed flats. */
export class Props implements PropsPart {
  private g: Game;
  private assets: Assets;
  private tiles = new Map<string, MeshStandardMaterial>();
  private flats = new Map<string, MeshStandardMaterial>();
  /** What the station has printed on its microphones. */
  private sign: StationSign | null = null;
  constructor(g: Game) { this.g = g; this.assets = (g as any).assets; benchFor(g); }

  private doors: Openings | null = null;
  /**
   * Furniture that really opens: `const fridge = g.props.opens('fridge', { at: [2, -3], facing: 180 })`, then `fridge.open()`, `fridge.part('freezer').open(1.5, 0.4)`; a player gets a prompt, and people lay
   * hands on it (`part` is a `Moving`). What there is: `./gecam help props`.
   */
  opens(kind: string, o: OpensOptions = {}): Opening { const x = (this.doors ??= new Openings(this.g, (id) => this.prefab(id, 'props.opens'))).add(kind, o); this.looked(`opens:${x.kind}`, x.object); return x; }
  /** All of that kind there is in the world. */
  get openings(): readonly Opening[] { return this.doors?.all ?? []; }

  /** The loaded model itself, for parts that place things their own way. */
  prefab(id: string, where = 'props.add'): Prefab { return this.assets.source?.items?.[id]?.kind === 'boat' ? this.ashore(id, where) : shaped(this.g, this.assets.get<Prefab>(id, 'model', where)); }
  /** A boat that lies on land, a slip or a trailer is a thing like others: its keel on the ground, its bow where it faces. On the water it is g.vehicles.add. */
  private ashore(id: string, where: string): Prefab {
    let p = this.landed.get(id); if (p) return p; const { item, scene } = this.assets.get<Prefab>(id, 'boat', where), whole = new Group(), hull = scene.clone(true); hull.rotation.y = Math.PI; hull.position.y = -new Box3().setFromObject(hull, true).min.y; whole.add(hull); p = { item, scene: whole, size: item.data?.['size'] as [number, number, number] ?? [2, 2, 5], ground: 'wood' }; this.landed.set(id, p); return p;
  }
  private readonly landed = new Map<string, Prefab>();

  add(id: string, o: Collider & { at?: Place; facing?: Facing; scale?: number; tilt?: number; on?: Object3D; lit?: boolean; words?: string } = {}): Object3D {
    // What opens, by its name (`g.props.add('fridge')`), and names that mean something else (`guitar`: guitar_acoustic): see library/make/things.
    const known = this.assets.source?.items?.[id]?.data as { as?: string; opens?: boolean } | undefined; if (id.startsWith('opens:')) return this.opens(id.slice(6), o as OpensOptions).object; if (known?.opens) { const { at, facing, on } = o; return this.opens(id, { ...(at ? { at } : {}), ...(facing !== undefined ? { facing } : {}), ...(on ? { on } : {}) }).object; } if (known?.as) return this.add(known.as, o);
    const v = options('props.add', o, { at: 'point?', facing: ['number|point', 180], scale: ['positive', 1], tilt: ['number', 0], on: 'object?', solid: ['any', undefined], surface: 'string?', moves: ['boolean', false], loose: 'any?', lit: 'boolean?', words: 'string?' }), p = this.prefab(id), loose = v.moves ? undefined : v.loose ?? (LOOSE[id] ? LOOSE[id] * v.scale ** 3 : undefined); if (v.words !== undefined && !says(id)) fail('props.add', `"${id}" has no place for words`, 'words are painted on: protest_sign, sign_board, sign_highway, chalkboard.');
    const c = p.scene.clone();
    c.name = id;
    c.scale.multiplyScalar(v.scale);
    c.rotation.z = (v.tilt * Math.PI) / 180;
    // It turns about the middle of its foot. What only leans a little sinks in on one side, as it should; what lies on its side or stands on edge would be half in the ground: it comes up until it rests on it.
    const up = Math.abs(v.tilt) > 20 ? -new Box3().setFromObject(c, true).min.y : 0;
    this.signed(id, c); alive(this.g, id, c, v.words);
    // Lamps bring their own light: data.lamps = [{ at: [x, y, z] in the model, kind, lm, kelvin, ... }]. On after dark unless told otherwise.
    if (p.item.data?.lamps) c.userData.lamps = (p.item.data.lamps as any[]).map(({ at, look, in: part, ...q }) => { const l = this.g.light.lamp(q), to = part && c.getObjectByName(part); l.position.fromArray(at); if (look) l.lookAt(new Vector3().fromArray(look)); l.on = v.lit ?? this.g.sky.night; c.add(l); if (to) { c.updateWorldMatrix(true, true); to.attach(l); } return l; });
    // Small things block nobody's way; big ones do, by their real shape.
    const small = Math.max(...p.size) * v.scale < 0.35, solid = v.solid ?? (p.item.data?.solid ?? (small ? false : 'mesh')), counts = (): void => numbered(this.g, 'prop', c, { id, o: { scale: v.scale, solid, surface: v.surface ?? p.ground, moves: v.moves, lit: v.lit, words: v.words, ...(v.loose !== undefined ? { loose: v.loose } : {}) } });
    if (v.on) { if (v.at) c.position.copy(Array.isArray(v.at) ? new Vector3(v.at[0], v.at.length === 3 ? v.at[1] : 0, v.at[v.at.length - 1]) : v.at); c.position.y += up; v.on.add(c); let { facing } = v;
      if (typeof facing !== 'number') { v.on.updateWorldMatrix(true, false); facing = this.g.world.heading(v.on.worldToLocal(this.g.world.point(facing)), c.position); } // degrees count from its own north, but a place to look at is one of the world
      c.rotation.y = ((180 - facing) * Math.PI) / 180; if (solid || loose) this.g.world.add(c, { solid, surface: v.surface ?? p.ground, moves: v.moves, ...(loose ? { loose } : {}) }); counts(); this.looked(id, c); return c; }
    let at: Place = v.at ?? [0, 0]; if (up) { at = Array.isArray(at) ? new Vector3(at[0], at.length === 3 ? at[1] : this.g.world.ground(at[0], at[1]).y, at[at.length - 1]) : this.g.world.point(at); at.y += up; }
    const mark = (o.at as unknown as Object3D | undefined)?.isObject3D ? (o.at as unknown as Object3D) : null, put = mark && (!up || (this.g.world as unknown as World).carry?.within(mark.parent)) ? mark : null; /* what has come up is put down there, unless the place goes away with a deck */ this.g.world.add(c, { at: (put as unknown as Place) ?? at, facing: v.facing, solid, surface: v.surface ?? p.ground, moves: v.moves, ...(loose ? { loose } : {}) }); if (put && up) { c.position.y += up; c.updateMatrixWorld(true); } counts(); this.looked(id, c); return c;
  }
  /** The tools say if it stands in a wall or looks into one. */
  private looked(id: string, o: Object3D): void { (this.g.world as unknown as { doubts?: { thing(id: string, o: Object3D): void } | null }).doubts?.thing(id, o); }

  /** A reporter's microphone wears the sign of the game's station on its cube, in whose hand it ever is. @internal */
  signed(id: string, o: Object3D): void { const s = (this.g as any).spec?.station; if (id === 'microphone' && s) (this.sign ??= new StationSign(s)).on(o); }

  /** A tiling library material for your own meshes. `metres` is what one repeat covers. */
  material(id: string, o: { metres?: number; tint?: string | number; rough?: number } = {}): MeshStandardMaterial {
    const v = options('props.material', o, { metres: 'positive?', tint: 'color?', rough: 'number?' }), t = this.assets.get<Tile>(id, 'material', 'props.material'), key = `${id}|${v.metres}|${v.tint}|${v.rough}`;
    let m = this.tiles.get(key);
    if (!m) {
      this.tiles.set(key, (m = t.material.clone()));
      m.userData = { ...t.material.userData, metres: v.metres ?? t.metres };
      if (v.tint !== undefined) m.color.set(v.tint);
      if (v.rough !== undefined) m.roughness = v.rough;
    }
    return m;
  }

  scatter(ids: readonly string[], o: { area: Area; count?: number; every?: number; avoid?: readonly Area[]; scale?: [number, number]; solid?: boolean; seed?: string }): Object3D {
    const v = options('props.scatter', o, { area: 'object', count: 'integer?', every: 'positive?', avoid: ['array', []], scale: ['array', [0.85, 1.2]], solid: ['boolean', false], seed: ['string', 'scatter'] });
    if (!ids?.length) fail('props.scatter', 'the list of models is empty', "name at least one: g.props.scatter(['stone_cairn'], { area, count: 40 }).");
    const size = areaSize(v.area), n = v.count ?? Math.round(size / (v.every ?? 3) ** 2), rng = this.g.rng.fork(v.seed), spots: Matrix4[][] = ids.map(() => []), q = new Quaternion(), up = new Vector3(0, 1, 0);
    if (n > 20000) fail('props.scatter', `that would be ${n} things`, 'raise `every` (metres between them) or give a smaller area.');
    for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
      const [x, z] = inArea(v.area, rng);
      if ((v.avoid as Area[]).some((a) => contains(a, x, z))) continue;
      const gr = this.g.world.ground(x, z), s = rng.range(v.scale[0], v.scale[1]);
      q.setFromUnitVectors(up, gr.normal.lerp(up, 0.4).normalize()).multiply(new Quaternion().setFromAxisAngle(up, rng.range(0, Math.PI * 2)));
      spots[rng.int(0, ids.length - 1)].push(new Matrix4().compose(new Vector3(x, gr.y, z), q, new Vector3(s, s, s)));
      i++;
    }
    const all = new Group();
    ids.forEach((id, k) => { if (spots[k].length) all.add(this.instances(id, spots[k])); });
    return this.g.world.add(all, { solid: v.solid ? 'mesh' : false });
  }

  /** One instanced mesh per material of a model, at all the given places. */
  instances(id: string, at: readonly Matrix4[], tint?: (i: number) => number): Group {
    const p = this.prefab(id, 'props.scatter'), out = new Group();
    out.name = id;
    p.scene.updateMatrixWorld(true);
    const inv = new Matrix4().copy(p.scene.matrixWorld).invert();
    p.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const local = new Matrix4().multiplyMatrices(inv, m.matrixWorld), im = new InstancedMesh(m.geometry as BufferGeometry, m.material as Material, at.length), x = new Matrix4();
      at.forEach((a, i) => im.setMatrixAt(i, x.multiplyMatrices(a, local)));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      void tint;
      out.add(im);
    });
    return out;
  }

  picture(id: string, o: { at: Place; facing: Facing; width?: number; lit?: boolean; lying?: boolean; part?: [number, number, number, number] }): Object3D {
    const v = options('props.picture', o, { at: 'point', facing: 'number|point', width: 'positive?', lit: 'boolean?', lying: ['boolean', false], part: ['array', [0, 0, 1, 1]] }), f = this.assets.get<Flat>(id, 'picture', 'props.picture');
    const [x0, y0, x1, y1] = v.part as number[]; if (!(x1 > x0 && y1 > y0 && x1 - x0 + y1 - y0 < Infinity)) fail('props.picture', `part is [${v.part}]`, 'write part: [left, top, right, bottom] as shares of the picture, [0, 0, 0.5, 1] for its left half.');
    const w = v.width ?? f.size[0] * (x1 - x0), h = (w * f.size[1] * (y1 - y0)) / (f.size[0] * (x1 - x0)), geo = new PlaneGeometry(w, h), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, x0 + uv.getX(i) * (x1 - x0), y0 + (1 - uv.getY(i)) * (y1 - y0));
    if (v.lying) geo.rotateX(-Math.PI / 2);
    const mesh = new Mesh(geo, this.flat(id, v.lit));
    mesh.name = id;
    const at = this.g.world.point(v.at);
    if (Array.isArray(v.at) && v.at.length === 2) at.y += v.lying ? 0.006 : h / 2;
    mesh.position.copy(at);
    mesh.rotation.y = (-(this.g.world.heading(v.facing, at) + 180) * Math.PI) / 180;
    this.g.world.add(mesh, { solid: v.lying ? false : 'box' }); if (!v.lying) this.looked(`picture_${id}`, mesh); return mesh;
  }
  /** The material of a photographed flat; glows after dark unless told otherwise. */
  flat(id: string, lit?: boolean): MeshStandardMaterial {
    const on = lit ?? this.g.sky.night, key = `${id}|${on}`;
    let m = this.flats.get(key);
    if (!m) {
      const f = this.assets.get<Flat>(id, 'picture', 'props.picture');
      this.flats.set(key, (m = new MeshStandardMaterial({ map: f.color, roughness: 0.85 })));
      if (f.glow && on) { m.emissiveMap = f.glow; m.emissive.set(0xffffff); m.emissiveIntensity = f.nits; }
    }
    return m;
  }
  /** Outer size of a model in metres: width, height, depth. */
  size(id: string): Vector3 { return new Box3().setFromObject(this.prefab(id).scene).getSize(new Vector3()); }
}

export function areaSize(a: Area): number {
  if ('round' in a) return Math.PI * a.radius ** 2;
  if ('from' in a) return Math.abs((a.to[0] - a.from[0]) * (a.to[1] - a.from[1]));
  let l = 0;
  for (let i = 1; i < a.along.length; i++) l += flat2(a.along[i]).distanceTo(flat2(a.along[i - 1]));
  return l * a.width;
}
const flat2 = (p: Place): Vector2 => (Array.isArray(p) ? new Vector2(p[0], p[p.length - 1]) : (p as Object3D).isObject3D ? new Vector2((p as Object3D).getWorldPosition(SPOT).x, SPOT.z) : new Vector2((p as Vector3).x, (p as Vector3).z)), SPOT = new Vector3();
export function contains(a: Area, x: number, z: number): boolean {
  if ('round' in a) { const c = flat2(a.round); return Math.hypot(x - c.x, z - c.y) < a.radius; }
  if ('from' in a) return x > Math.min(a.from[0], a.to[0]) && x < Math.max(a.from[0], a.to[0]) && z > Math.min(a.from[1], a.to[1]) && z < Math.max(a.from[1], a.to[1]);
  for (let i = 1; i < a.along.length; i++) { const p = flat2(a.along[i - 1]), q = flat2(a.along[i]), d = q.clone().sub(p), t = Math.max(0, Math.min(1, ((x - p.x) * d.x + (z - p.y) * d.y) / (d.lengthSq() || 1))); if (Math.hypot(x - p.x - d.x * t, z - p.y - d.y * t) < a.width / 2) return true; }
  return false;
}
export function inArea(a: Area, r: { next(): number; range(a: number, b: number): number }): [number, number] {
  if ('round' in a) { const c = flat2(a.round), d = Math.sqrt(r.next()) * a.radius, t = r.range(0, Math.PI * 2); return [c.x + Math.cos(t) * d, c.y + Math.sin(t) * d]; }
  if ('from' in a) return [r.range(Math.min(a.from[0], a.to[0]), Math.max(a.from[0], a.to[0])), r.range(Math.min(a.from[1], a.to[1]), Math.max(a.from[1], a.to[1]))];
  const len = a.along.slice(1).map((p, i) => flat2(p).distanceTo(flat2(a.along[i]))), total = len.reduce((x, y) => x + y, 0);
  let t = r.next() * total, i = 0;
  while (i < len.length - 1 && t > len[i]) t -= len[i++];
  const p = flat2(a.along[i]), q = flat2(a.along[i + 1]), d = q.clone().sub(p).normalize(), s = r.range(-a.width / 2, a.width / 2);
  return [p.x + d.x * t - d.y * s, p.y + d.y * t + d.x * s];
}
