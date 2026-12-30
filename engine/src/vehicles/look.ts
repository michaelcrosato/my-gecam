import { Box3, BufferAttribute, BufferGeometry, CircleGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, Object3D, Vector3, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Lamp } from '../light/lamps.ts';
import { TriMesh } from '../world/trimesh.ts';
import type { Car, Dent, VehicleData } from './car.ts';
import { dyeFor, own, OWN_EYES } from './cloth.ts';
import { Cockpit } from './cockpit.ts';
import { Leaves, type Made, some, stays } from './leaves.ts';
import { paintOf } from './colors.ts';
import { glassMaterial, type Pane, paneOf, withoutWipers } from './glass.ts';
import type { Vehicles } from './index.ts';
import type { CrewModel, VehicleModel } from './load.ts';
import { Liveries, skinned } from './livery.ts';
import type { ArmModel } from '../action/hands.ts';
import { looksOf, sightsOf } from '../core/seats.ts';
import { type HandSkin, skinOf } from './grip.ts';
import { DriversHands, type Ease, facing, type Rim, type Wheel, wheelOf } from './hands.ts';
import { Sitter } from './sitter.ts';
import { endSkin, Numbers, type NumberSpec, numberSkin, Signs, signSkin } from './numbers.ts';
import { Plates } from './plates.ts';
import { type Cut, press, RayBody, RayKit } from './rays.ts';
import { SideStand } from './stand.ts';
import { aged, agedData, agedModel, type Wear } from './wear.ts';
import { ofThing } from '../render/still-draws.ts';

const { attribute, texture, uv, vec2, vec3, vec4, cameraPosition, modelWorldMatrix, float, mix, smoothstep, uniform, positionGeometry, normalGeometry, mx_noise_float, normalMap, positionViewDirection, transformNormalToView, dot, pow, min, max, clamp: clampN, materialColor } = TSL as any;
/** Lumens of the lamp in the ceiling: ten watts behind yellowed plastic. */
export const DOME = 115;
const NEAR = 44, FAR = 54, CLOSE = 120, MOST = 9, AWAY = -900; /** The simple model has no doors: whoever has one open is drawn in full as far as one could see that. */ const AJAR = 260;

/** Dirt as it settles: road film low down, dust on top, blotchy. Set per vehicle in userData.dirt of the mesh. */
const dirtOf = ofThing(uniform(0.3).onObjectUpdate(({ object }: any) => object.userData.dirt ?? 0.3), 'dirt');
/** Height of the sill: road film begins there, whatever the size of the vehicle. */
const sillOf = ofThing(uniform(0.2).onObjectUpdate(({ object }: any) => object.userData.sill ?? 0.2), 'sill');
const film = (() => { const p = positionGeometry, low = smoothstep(sillOf.add(0.66), sillOf.sub(0.02), p.y), top = smoothstep(0.6, 0.97, normalGeometry.y), blot = mx_noise_float(p.mul(vec3(2.6, 4.2, 1.9))).mul(0.6).add(mx_noise_float(p.mul(vec3(11, 7, 9))).mul(0.32)).add(0.62); return clampN(dirtOf.mul(low.mul(1.5).add(top.mul(0.5)).add(0.2)).mul(blot), 0, 0.92); })();
const MUD = vec3(0.112, 0.094, 0.074);
const level = ofThing(uniform(0).onObjectUpdate(({ material }: any) => material.userData.level ?? 0), '.level');
/** The inside of one car: factors that turn its dashboard from the colour its picture has into the one it should have, and how polished it is. */
const PLAIN = new Color(1, 1, 1), insideOf = ofThing(uniform(PLAIN.clone()).onObjectUpdate(({ object }: any) => object.userData.inside ?? PLAIN), 'inside'), shineOf = ofThing(uniform(0).onObjectUpdate(({ object }: any) => object.userData.shine ?? 0), 'shine');

/** How colour, roughness, metal and glow of a part are worked out. All cars of a kind share these nodes, or a shader would be put together for every one that comes near. */
interface Recipe { color: any; rough?: any; metal?: any; glow?: any }
interface Kit { id: string; recipes: Record<string, Recipe>; /** What is worked out once for all of a kind, before the first full model of it. */ readying: Generator<void, void, void> | null; ready: boolean; rays: RayKit; wear: Wear | null; data: VehicleData; model: VehicleModel; shell: Material; wheel: Material; cabin: Material | null; glass: Material; mirror: Material; paintMap: any; hit: TriMesh | null; glassFrom: number; lamps: string[]; /** Distant ones, drawn together, page by page. */ pages: Pool[]; coat: Material | null; crew: CrewModel[]; /** The rider of a motorcycle as a plain shape. */ rider: BufferGeometry | null; /** The arms of its driver, and how each kind of hand suits the wheel. */ arm: ArmModel | null; ease: Map<string, Ease>; /** The steering wheel as hands feel it, with a round rim, and the gear lever, cut out of the cabin. */ wheelAt: Wheel | null; stick: BufferGeometry | null; /** Its windscreen, and the body without wipers, made when it first rains. */ pane: Pane | null; bare?: BufferGeometry | null; /** What opens on it, and of the cabin the triangles that are left without the lever, if that was taken out. */ leaves: Leaves | null; kept: Uint32Array | null; /** What it takes to draw it with something open, on its way or done. */ apart: Generator<void, void, void> | boolean; /** For shots at one with a door open. */ pieces: Map<number, { mesh: TriMesh; glass: number } | null> }
/** Distant ones of one kind, all in one go. */
interface Pool { paint: InstancedMesh; shell: InstancedMesh; glass: InstancedMesh | null; number: InstancedMesh | null; rider: InstancedMesh | null; free: number[]; used: Uint8Array; size: number; age: number; /** Has the card all it needs of it? */ ready: boolean }

const EMIT: Record<string, { color: [number, number, number]; nits: number; beam?: 1 | -1 }> = {
  head: { color: [1, 0.86, 0.66], nits: 52000, beam: 1 }, tail: { color: [1, 0.035, 0.015], nits: 2000 }, brake: { color: [1, 0.035, 0.015], nits: 13000 }, reverse: { color: [1, 0.9, 0.74], nits: 7000 }, indicator_l: { color: [1, 0.36, 0.03], nits: 7500 }, indicator_r: { color: [1, 0.36, 0.03], nits: 7500 },
  marker: { color: [1, 0.3, 0.04], nits: 500 }, sign: { color: [1, 0.82, 0.5], nits: 900 }, beacon_l: { color: [0.04, 0.12, 1], nits: 22000 }, beacon_r: { color: [1, 0.03, 0.02], nits: 22000 }, spot: { color: [1, 0.9, 0.75], nits: 2000 },
};

/** How the paint of a kind is worked out. `skin`: the livery of one car. */
function paintRecipe(kit: Kit, skin: any = null): Recipe {
  const map = kit.paintMap; let color = mix(skin ?? (map ? texture(map, uv()).rgb : materialColor), MUD, film.mul(0.9)), rough: any = (kit.data as any).matte ? float(0.78) : mix(float(map ? 0.2 : 0.15), float(0.86), film), metal: any;
  if (kit.wear && kit.wear !== 'crashed') { const a = aged(kit.wear, color, rough, float(0), true); color = a.color; rough = a.rough; metal = a.metal; } return { color, rough, metal };
}
function lampMaterial(kit: Kit, fn: string): MeshStandardNodeMaterial {
  const e = EMIT[fn] ?? EMIT.marker, q = (kit.recipes[fn] ??= lampRecipe(kit, e)), m = new MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0, color: new Color(...e.color).multiplyScalar(0.35) });
  m.colorNode = q.color; if (q.rough) m.roughnessNode = q.rough; m.emissiveNode = q.glow; m.emissive.setRGB(...e.color); m.emissiveIntensity = 0; m.userData = { level: 0, nits: e.nits, surface: { lamp: true, noShadow: true, keen: !e.beam, retro: fn === 'head' ? 0 : 0.22 } }; return m;
}
function lampRecipe(kit: Kit, e: (typeof EMIT)[string]): Recipe {
  const map = kit.model.tex.color ? texture(kit.model.tex.color, uv()).rgb : vec3(0.4); let color = mix(map, MUD, film.mul(0.7)), rough: any; const c = vec3(...e.color), pattern = clampN(max(map.r, max(map.g, map.b)).mul(1.6).add(0.25), 0, 1.4); let glow = c.mul(pattern).mul(level);
  if (e.beam) { const f = max(dot(positionViewDirection, transformNormalToView(vec3(0, 0, -e.beam))), 0); glow = glow.mul(pow(f, 40).mul(0.9).add(pow(f, 4).mul(0.07)).add(0.012)); }
  if (kit.wear === 'burnt') { const a = aged('burnt', color, float(0.5), float(0), false); color = a.color; rough = a.rough; } return { color, rough, glow };
}
const merge = (list: (BufferGeometry | undefined)[]): BufferGeometry | null => {
  const g = list.filter(Boolean) as BufferGeometry[]; if (!g.length) return null; let n = 0, k = 0; for (const x of g) { n += x.attributes.position.count; k += x.index!.count; }
  const p = new Float32Array(n * 3), q = new Float32Array(n * 3), t = new Float32Array(n * 2), I = new Uint32Array(k); let a = 0, b = 0; for (const x of g) { p.set(x.attributes.position.array, a * 3); q.set(x.attributes.normal.array, a * 3); t.set(x.attributes.uv.array, a * 2); for (let i = 0; i < x.index!.count; i++) I[b + i] = x.index!.array[i] + a; a += x.attributes.position.count; b += x.index!.count; }
  const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(p, 3)); o.setAttribute('normal', new BufferAttribute(q, 3)); o.setAttribute('uv', new BufferAttribute(t, 2)); o.setIndex(new BufferAttribute(I, 1)); o.computeBoundingSphere(); return o;
};

/** The full model of one vehicle near the camera. Kept and handed on, so nothing is rebuilt when cars come and go. */
class Shell {
  readonly kit: Kit;
  readonly group = new Group();
  readonly paint: Mesh | null;
  readonly body: Mesh;
  readonly cabin: Mesh | null;
  readonly steering: Object3D | null = null; readonly rim: Rim | null = null; /** The gear lever, turning about its foot. */ readonly lever: Object3D | null = null; private readonly lag: { of: Car | null; a: number; b: number } = { of: null, a: 0, b: 0 }; private seen = 0;
  readonly glass: Mesh | null;
  readonly wheels: { hub: Group; mesh: Mesh; of: number }[] = [];
  readonly lamps = new Map<string, Mesh>();
  readonly plates: Mesh | null = null;
  /** Its race number on doors and roof. */
  readonly number: Mesh | null = null;
  readonly town: Mesh | null = null;
  /** The picture of the livery, exchanged with the car. */
  private canvas: any = null;
  readonly mirrors: Mesh | null; private readonly prop: SideStand | null = null;
  /** Whoever sits in it, and what his hands do. */ readonly seat: Group | null = null; sitter: Sitter | null = null; private player = false; private sitters = new Map<CrewModel, Sitter>(); hands: DriversHands | null = null; private shifts = -1; private posed = false;
  readonly heads: Lamp[] = [];
  readonly beam: Lamp;
  readonly tail: Lamp;
  readonly blue: Lamp[] = []; /** In the ceiling, on while a door is open; made when the first one is. */ private dome: Lamp | null = null;
  cockpit: Cockpit | null = null;
  car: Car | null = null;
  /** Pictures until it may be seen: its place in the last picture must be known first. */
  hidden = 1;
  /** Has the card all it needs of it? The first of its kind in a running game takes a moment, and the simple model stands in for it. */
  ready = true;
  dents = 0;
  private own: BufferGeometry[] = [];
  private paintMat: MeshStandardNodeMaterial;
  /** Parts of which a door may take something along, and whose their triangles are; made when the first one opens. Which leaves hang on the doors of the car now, and with what. */
  private panels: Panel[] | null = null; private parted = 0; private leaves: { on: Group; mesh: Map<Mesh, Mesh>; made: Mesh[] }[] = []; /** The frames that open doors leave, and dented shapes for as long as one is open. */ private frames: (Mesh[] | null)[] = []; private torn: BufferGeometry[] = [];

  constructor(kit: Kit, fleet: Fleet) {
    this.fleet = fleet; this.kit = kit; const part = kit.model.parts, d = kit.data, add = (g: BufferGeometry | undefined | null, m: Material): Mesh | null => { if (!g) return null; const o = new Mesh(g, m); o.frustumCulled = false; o.userData.solid = false; o.userData.rays = false; this.group.add(o); return o; }; // rays see one mesh for the whole car instead: rays.ts
    this.group.name = 'near';
    wheelIn(kit); leverIn(kit); if (kit.data.livery && fleet.liveries.ready()) this.canvas = texture(fleet.liveries.sheet!, uv());
    const pm = (this.paintMat = new MeshStandardNodeMaterial({ roughness: 0.15, metalness: 0, side: 2 })), q = this.canvas ? paintRecipe(kit, this.canvas.rgb) : (kit.recipes.paint ??= paintRecipe(kit)); pm.colorNode = q.color; pm.roughnessNode = q.rough; if (q.metal) pm.metalnessNode = q.metal; pm.userData.surface = {}; pm.userData.soft = true; if (kit.paintMap) pm.color.setRGB(0.5, 0.5, 0.5);
    this.paint = add(part.get('paint'), pm); this.body = add(part.get('shell'), kit.shell)!; this.cabin = kit.cabin ? add(part.get('cabin'), kit.cabin) : null; this.glass = add(part.get('glass'), kit.glass);
    const st = part.get('steering'); if (st && kit.cabin && d.steering) { const o = new Group(), turn = new Group(); o.position.set(...d.steering.at); o.quaternion.copy(facing(d.steering.axis)); const w = kit.wheelAt!; for (const g of [w.hub, w.ring]) { const m = new Mesh(g, kit.cabin); m.userData.rays = false; m.userData.solid = false; m.frustumCulled = false; turn.add(m); } o.add(turn); this.group.add(o); this.steering = turn; this.rim = w.rim; }
    const lv = d.lever; if (lv && kit.cabin && this.cabin) { if (kit.stick) { this.lever = new Group(); this.lever.position.set(...lv.foot); const m = new Mesh(kit.stick, kit.cabin); m.userData.rays = false; m.userData.solid = false; m.frustumCulled = false; this.lever.add(m); this.group.add(this.lever); } }
    for (const [k, of] of [['fl', 0], ['fr', 1], ['rl', 2], ['rr', 3], ['f', 0], ['r', 2]] as const) { const w = d.wheels[k]; if (!w) continue; const hub = new Group(), g = (k[0] === 'r' && part.get('wheel_rear')) || part.get('wheel')!, mesh = new Mesh(g, kit.wheel); mesh.frustumCulled = false; mesh.userData.solid = false; mesh.userData.rays = false; if (k[1] === 'r') { const flip = new Group(); flip.rotation.y = Math.PI; flip.add(mesh); hub.add(flip); } else hub.add(mesh); hub.position.set(w[0], w[1], w[2]); hub.rotation.order = 'YXZ'; this.group.add(hub); this.wheels.push({ hub, mesh, of }); }
    for (const fn of kit.lamps) { const m = add(part.get('lamp_' + fn), lampMaterial(kit, fn)); if (m) this.lamps.set(fn, m); }
    if (d.saddle) { this.prop = new SideStand(); this.group.add(this.prop.object); }
    if (d.plates && fleet.plates.texture && kit.wear !== 'burnt') { const quads = Object.values(d.plates).map((p) => plateQuad(p)); this.plates = add(merge(quads), fleet.plateMat); }
    const skin = fleet.skin(kit), ink = skin && fleet.numbers.material; if (skin && ink) this.number = add(Numbers.room(skin.clone()), ink); const sign = fleet.sign(kit); if (sign) this.town = add(sign.clone(), kit.shell);
    this.mirrors = add(merge(['mirror_in', 'mirror_l', 'mirror_r'].map((k) => part.get(k))), kit.mirror);
    if (kit.crew.length) { const e = this.eyes(); if (e) { this.seat = new Group(); this.seat.position.set(e[0], e[1], e[2]); this.group.add(this.seat); } }
    // ---- light it gives: for pictures only (shine.ts says what of it falls on people)
    const head = d.lamps?.head ?? []; for (const [i, s] of [[0, -1], [1, 1]] as const) { const h = head[i] ?? head[0], l = new Lamp({ kind: 'headlamp', lm: 620, kelvin: 3150 }); l.on = false; if (h) l.position.set(head.length > 1 ? h[0] : (s * h[3]) / 2.4, h[1], h[2] - h[5] / 2 - 0.06); else l.position.set(s * 0.55, 0.65, d.outline.from - 0.05); l.rotation.set(-0.012, s * -0.012, 0); this.group.add(l); this.heads.push(l); }
    this.beam = new Lamp({ kind: 'spot', lm: 900, kelvin: 3200, angle: 17, soft: 0.95, radius: 0.08 }); this.beam.on = false; this.beam.position.set(0, this.heads[0].position.y, this.heads[0].position.z - 0.02); this.beam.rotation.x = -0.004; this.group.add(this.beam);
    const t = d.lamps?.tail?.[0] ?? d.lamps?.brake?.[0]; this.tail = new Lamp({ kind: 'spot', lm: 7, color: '#ff1408', angle: 150, soft: 1, radius: 0.09 }); this.tail.on = false; this.tail.position.set(0, t ? t[1] : 0.7, d.outline.to + 0.05); this.tail.rotation.y = Math.PI; this.group.add(this.tail);
    if (d.beacons) for (const s of ['l', 'r']) { const p = d.points[`beacon_${s}`]; if (!p) continue; const l = new Lamp({ kind: 'spot', lm: 1500, color: d.beacons === 'us' && s === 'l' ? '#1530ff' : '#ff1808', angle: 46, soft: 0.8, radius: 0.05 }); l.on = false; l.rotation.order = 'YXZ'; l.position.set(p[0], p[1] + 0.12, p[2]); this.group.add(l); this.blue.push(l); }
    for (const l of [...this.heads, this.beam, this.tail, ...this.blue]) l.userData.reckoned = true;
  }

  give(car: Car, fleet: Fleet): void {
    this.car = car; car.object.add(this.group); this.group.position.set(0, 0, 0); this.hidden = 2; const c = paintOf(car.color), m = this.paintMat; if (!this.kit.paintMap) { m.color.setRGB(...c.rgb); m.metalness = c.flake; }
    this.group.traverse((o) => { o.userData.dirt = car.dirt; o.userData.sill = car.data.body.lo[1]; }); if (this.plates) { const u = this.plates.geometry.attributes.uv as BufferAttribute, [a, b, e, f] = fleet.plates.cell(car.plate, car.data.plate ?? null); for (let i = 0; i < u.count; i += 4) { u.setXY(i, a, f); u.setXY(i + 1, e, f); u.setXY(i + 2, e, b); u.setXY(i + 3, a, b); } u.needsUpdate = true; }
    if (this.canvas && car.livery) this.canvas.value = fleet.liveries.near(car.livery, car.data) ?? this.canvas.value;
    if (this.number) { this.number.visible = car.number !== null; Numbers.dress(this.number.geometry, 0, this.number.geometry.attributes.position.count, car.number ?? 0, car.livery?.ink ?? '#f1eee5', car.livery?.edge ?? '#0f0f11', car.livery?.shift ?? 0); }
    if (this.town) { const D = car.data, e = D.title?.ends[0], m = car.town ? fleet.signs.material(car.town, (D.title ?? D.town)!.ink, e && e[1] / e[2]) : null; this.town.visible = !!m; if (m) this.town.material = m; }
    this.dress(car);
    this.furnish(car); this.straighten(); if (car.dents.length) this.bend(car.dents); if (this.kit.apart === true) this.part(car.ajar); this.show(false);
  }
  private fleet: Fleet; /** What he wears, whose arms these are, and their hand. */ private wears: Car['sleeves'] = null; arm: ArmModel | null = null; private hand: HandSkin | null = null;
  /** Whoever sits in it gets his sleeves, and hands that know this wheel. */
  private dress(car: Car): void {
    const w = (this.wears = car.sleeves), d = this.kit.data, st = d.steering, e = d.points.eye_driver, lever = this.lever && d.lever ? d.lever : null; this.arm = (w && w[0] !== '#' ? this.fleet.worn<ArmModel>('sleeve', w) : null) ?? this.kit.arm; this.hand = this.arm ? skinOf(this.arm) : null;
    this.shifts = -1; this.hands = st && e && this.rim && this.hand ? new DriversHands(this.hand, this.rim, st.at, st.axis, lever && lever.knob[0] > e[0] ? 1 : 0, lever) : null; this.sit(car.player);
  }
  /** The inside in the colour the game wants. */
  private furnish(car: Car): void { const c = (this.fitted = car.inner), is = this.kit.data.inside, want = new Color(c.color), f = is ? new Color(want.r / is[0], want.g / is[1], want.b / is[2]) : PLAIN; for (const o of [this.cabin, this.steering, this.lever]) o?.traverse((m) => { m.userData.inside = f; m.userData.shine = o === this.steering ? Math.max(c.shine, 0.6) : c.shine; }); /* hands polish a wheel: lamps run along its rim */ }
  private fitted: Car['inner'] | null = null; /** Where all cameras are that take pictures. */ eyes3: readonly Vector3[] = [];
  /** Somebody takes the seat: the player, who is the one the sleeves belong to, or whoever drives this car. */
  private sit(player: boolean): void {
    this.player = player; if (!this.seat) return; const all = this.kit.crew, w = this.wears, who = (w && w[0] !== '#' ? this.fleet.worn<CrewModel>('crew', w) : null) ?? (player || w ? all[0] : all[Math.floor(this.car!.rng.fork('crew').next() * all.length)]); let s = this.sitters.get(who); if (!s) this.sitters.set(who, (s = new Sitter(who))); if (this.sitter !== s) { this.sitter?.mesh.removeFromParent(); this.seat.add(s.mesh); this.sitter = s; } s.mesh.userData.dye = dyeFor(w, who.material.userData.cloth);
    this.posed = false; const H = this.hands, o = s, ease = this.kit.ease; if (!H) return; const known = ease.get(o.skin.kind); if (known) H.feel(known); else ease.set(o.skin.kind, H.feel((side, m) => o.wrist(side, m, this.eyes()!)));
  }
  take(limbo: Object3D): void { this.part(0); this.cockpit?.hide(); const own = this.car?.placed('face')?.userData.lamp as Lamp | undefined; if (own) own.on = false; this.car = null; limbo.add(this.group); this.show(false); for (const l of [...this.heads, this.beam, this.tail, ...this.blue]) l.on = false; if (this.dome) this.dome.on = false; for (const m of this.lamps.values()) set(m, 0); this.straighten(); }
  show(on: boolean): void { this.group.traverse((o) => { if ((o as Mesh).isMesh) { if (o.userData.layer === undefined) return; if (on) o.layers.set(o.userData.layer); else o.layers.mask = 0; } }); }

  /** Dents: pushes the metal in round every blow. Works on copies, which rays see as well. */
  bend(list: readonly Dent[]): void {
    const { parted } = this; this.part(0); this.hammer(list); this.part(parted); // the blow goes over all of it, and not over each door by itself
  }
  private hammer(list: readonly Dent[]): void {
    this.dents += list.length; const L = this.kit.data.outline.to - this.kit.data.outline.from;
    for (const m of [this.paint, this.body, this.glass, ...this.lamps.values(), this.plates, this.number, this.town]) {
      if (!m) continue; const g = m.geometry; if (!this.own.includes(g)) { m.userData.whole ??= g; } const c = g.clone(), a = (c.attributes.position as BufferAttribute).array as Float32Array, any = press(a, list, L);
      if (!any) { c.dispose(); continue; } if (this.own.includes(g)) { this.own.splice(this.own.indexOf(g), 1); g.dispose(); }
      // Torn metal catches light in every direction: normals from the bent faces.
      const old = (c.attributes.normal.array as Float32Array).slice(); c.computeVertexNormals(); const n = c.attributes.normal.array as Float32Array, was = g.attributes.position.array as Float32Array; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - was[i]) + Math.abs(a[i + 1] - was[i + 1]) + Math.abs(a[i + 2] - was[i + 2]) < 1e-3) { n[i] = old[i]; n[i + 1] = old[i + 1]; n[i + 2] = old[i + 2]; }
      m.geometry = c; this.own.push(c);
    }
  }
  private straighten(): void { this.part(0); this.dents = 0; for (const m of [this.paint, this.body, this.glass, ...this.lamps.values(), this.plates, this.number, this.town]) if (m?.userData.whole) { m.geometry = m.userData.whole; m.userData.whole = undefined; } for (const g of this.own) g.dispose(); this.own.length = 0; }

  /** The doors in `mask` go out of the body and onto the doors of the car, which swing; all others stay in it, or go back, and with 0 it is whole again as it came from the library: the same shapes. */
  private part(mask: number): void {
    if (mask === this.parted) return; const c = this.car, k = this.kit, L = leavesOf(k), doors = c?.doors ?? [], P = (this.panels ??= panelsOf(this)), long = k.data.outline.to - k.data.outline.from; this.parted = mask; if (this.body.geometry === k.bare) this.body.geometry = k.model.parts.get('shell')!;
    // Dents: a model with doors of its own has them in the very shape that is parted; one that was cut open gets them once more, for as long as something is open.
    const dented = (g: BufferGeometry): BufferGeometry => { if (!c?.dents.length) return g; const o = g.clone(); press((o.attributes.position as BufferAttribute).array as Float32Array, c.dents, long); this.torn.push(o); return o; }, base = new Map<Panel, BufferGeometry>(); if (mask) { for (const g of this.torn) g.dispose(); this.torn.length = 0; for (const p of P) { const shut = (p.m.userData.shut ??= p.m.geometry) as BufferGeometry, own = p.part && L.cut ? L.base(p.part) : null; base.set(p, own && own !== k.model.parts.get(p.part!) ? dented(own) : shut); } }
    for (const p of P) { const { m, of } = p, rest = mask ? some(base.get(p)!, of, `rest ${mask}`, stays(mask)) : (m.userData.shut as BufferGeometry); if (rest) m.geometry = rest; if (m.userData.bare || !rest) m.visible = !!rest; m.userData.bare = !rest; }
    const mesh = (g: BufferGeometry, m: Mesh, on: Group): Mesh => { const o = new Mesh(g, m.material); o.frustumCulled = false; o.userData = Object.assign(Object.create(m.userData), { gid: undefined, layer: undefined, rays: false, solid: false }); /* dirt, cracks and rain as the part it belongs to has them */ on.add(o); return o; }, trim = (made: Made, on: Group): Mesh[] => ([[this.paint, made.paint], [this.body, made.shell], [this.cabin, made.cabin]] as const).flatMap(([m, g]) => (m && g ? [mesh(dented(g), m, on)] : []));
    doors.forEach((d, i) => {
      const l = this.leaves[i], f = this.frames[i]; if (!(mask & (1 << i))) { l?.on.removeFromParent(); for (const m of f ?? []) m.removeFromParent(); return; } const { on, mesh: all, made } = l ?? (this.leaves[i] = { on: new Group(), mesh: new Map<Mesh, Mesh>(), made: [] });
      for (const p of P) { const { m, of } = p, g = some(base.get(p)!, of, `leaf ${i + 1}`, (x) => x === i + 1); let o = all.get(m); if (!g) continue; if (!o) all.set(m, (o = mesh(g, m, on))); o.geometry = g; o.material = m.material; o.visible = m === this.mirrors || m.visible || !!m.userData.bare; }
      for (const m of made) m.removeFromParent(); this.leaves[i]!.made = trim(L.made(i), on); for (const m of f ?? []) m.removeFromParent(); this.frames[i] = trim(L.frame(i), this.group); on.visible = this.hidden === 0; d.object.add(on);
    }); if (!mask) { for (const { m } of P) m.userData.shut = undefined; for (const g of this.torn) g.dispose(); this.torn.length = 0; }
  }

  private eyes(): readonly number[] | undefined { const d = this.kit.data as VehicleData & { crewAt?: [number, number, number] }; return d.crewAt ?? d.points.eye_driver; }
  /** Everything that moves or shines, once per picture. */
  update(time: number, mine: boolean, dark: boolean): void {
    const c = this.car!; if (this.wears !== c.sleeves) this.dress(c); if (mine !== this.player) this.sit(mine); const b = c.body, on = c.lights !== 'off', high = c.lights === 'high' || c.flashing, live = c.powered, blink = (time * 1.42) % 1 < 0.52, has = (k: string) => !c.broken.has(k);
    if (c.fresh.length) { this.bend(c.fresh); c.fresh.length = 0; } if (c.ajar !== this.parted && (this.parted || this.kit.apart === true)) this.part(c.ajar); if (this.parted) for (const l of this.leaves) if (l) l.on.visible = this.hidden === 0;
    if (this.parted && this.glass) c.doors.forEach((d, i) => { const o = d.pane && this.leaves[i]?.mesh.get(this.glass!); if (!o) return; const [y, x] = d.pane!, k = 1 - d.window; o.scale.set(k || 1e-3, k || 1e-3, 1); o.position.set(x * (1 - k), y * (1 - k), 0); o.visible = k > 0.02; }); // it shrinks towards the sill: of glass nobody sees where the lower part of it is
    if (this.glass) { this.glass.userData.dirt = c.wear === 'rusty' ? 5 : c.dirt; this.glass.userData.cracks = c.glass > 0.15 ? c.glass : 0; }
    this.rain(c, time); this.prop?.set(c.stand);
    this.wheels.forEach(({ hub, of }) => { const w = b.wheels[of]; if (!w) return; hub.position.y = w.y + Math.max(-0.12, Math.min(0.14, w.up)) + (Number.isFinite(w.load) ? 0 : 0); hub.rotation.set(-w.turn % 6.283185307, -w.steer, 0); });
    // What the hands do: 15 turns of the wheel for one of the road wheels, and an arm follows a moment later, never in jerks and never faster than two turns a second.
    if (this.steering) {
      const dt = Math.max(0, Math.min(0.1, time - this.seen)), want = -c.steerAngle * (Math.PI / 180) * 15, k = 1 - Math.exp(-dt / 0.07), h = this.lag; this.seen = time; if (h.of !== c) { h.of = c; h.a = h.b = want; }
      h.a += (want - h.a) * k; h.b += Math.max(-12.6 * dt, Math.min(12.6 * dt, (h.a - h.b) * k)); this.steering.rotation.z = h.b;
      const H = this.hands; if (H && (mine || this.near)) { if (this.shifts < 0) this.shifts = c.shifts; const change = c.shifts !== this.shifts; this.shifts = c.shifts; H.wear((!(mine && this.inside) && this.sitter?.skin) || this.hand!); if (H.step(h.b, dt, change, c.gear)) this.posed = false; this.lever?.rotation.set(-H.lean.forward, 0, -H.lean.right); }
    }
    const lit = (fn: string, v: number) => { const m = this.lamps.get(fn); if (m) set(m, v); }, left = c.indicator === 'left' || c.indicator === 'both', right = c.indicator === 'right' || c.indicator === 'both', dead = (a: string, z: string) => (has(a) || has(z) ? 1 : 0);
    lit('head', live && (on || c.flashing) ? (high ? 1.5 : 1) * dead('head_l', 'head_r') : 0); const brake = live && c.braking; if (this.lamps.has('brake')) { lit('brake', brake ? 1 : 0); lit('tail', on && live ? 1 : 0); } else lit('tail', brake ? 8 : on && live ? 1 : 0);
    lit('reverse', live && b.gear < 0 ? 1 : 0); lit('indicator_l', left && blink ? 1 : 0); lit('indicator_r', right && blink ? 1 : 0); lit('marker', on ? 1 : 0); lit('sign', dark && live ? 1 : 0); lit('spot', 0);
    this.heads.forEach((l, i) => { l.on = live && (on || c.flashing) && has(i ? 'head_r' : 'head_l'); l.level = c.lights === 'off' && c.flashing ? 1 : 1; }); this.beam.on = live && high && (has('head_l') || has('head_r'));
    this.tail.on = live && (on || brake); this.tail.level = brake ? 8 : 1;
    const inside = c.opens?.glow ?? 0; if (inside > 0 && !this.dome && c.data.doors?.lamp) { const l = (this.dome = new Lamp({ kind: 'panel', lm: DOME, kelvin: 2650, size: [0.13, 0.055] })), [x, y, z] = c.data.doors.lamp; l.userData.reckoned = true; l.position.set(x, y - 0.012, z); l.rotation.x = -Math.PI / 2; this.group.add(l); } if (this.dome) { this.dome.on = inside > 0.004 && !c.wrecked; this.dome.level = inside * inside; }
    // Turning mirrors behind coloured glass: a sweep, not a blink.
    if (this.blue.length) { const on2 = c.beacon && !c.wrecked, a = time * 2 * Math.PI * this.fleet.turns; this.blue.forEach((l, i) => { l.on = on2; l.rotation.set(-0.03, (i ? -a : a) + i * 1.7, 0); }); for (const [i, k] of ['beacon_l', 'beacon_r'].entries()) { const m = this.lamps.get(k); if (m) { const s = Math.cos((i ? -a : a) + i * 1.7); set(m, on2 ? 0.05 + Math.max(0, s) ** 5 + 0.5 * Math.max(0, -s) ** 5 : 0); } } }
    if (this.seat) { const seen = seated(c), looks = mine && this.inside; this.seat.visible = seen && (this.near || c.spec.bike === true) && !this.manned; const o = this.sitter; if (o) { const m = o.mesh.material as Material, plain = (m.userData.plain ?? m) as Material, e = this.eyes()!, P = this.seat.position; o.mesh.material = !looks ? plain : own(plain, c.spec.bike ? null : o.wide);
      if (this.seat.visible) { if (this.hands) { if (mine) { P.set(e[0] + Math.max(-0.02, Math.min(0.02, b.ay * -0.0016)), e[1], e[2] + Math.max(-0.015, Math.min(0.015, b.ax * -0.0012))); this.posed = false; } if (!this.posed) o.drive(this.hands, P); this.posed = true; } else if (c.data.grips) o.ride(c.data.grips, e, b.pull); } } }
    // A camera that looks at the driver at night brings its own little lamp, as they do: or there is nothing to see but the lights behind him.
    const f = c.placed('face'); if (f) { let l = f.userData.lamp as Lamp | undefined; if (!l) { f.userData.lamp = l = new Lamp({ kind: 'spot', lm: 1, kelvin: 3400, angle: 52, soft: 1, radius: 0.03 }); l.userData.reckoned = true; l.position.set(0, 0.05, 0); f.add(l); } l.on = dark && this.eyes3.some((y) => f.getWorldPosition(at3).distanceTo(y) < 0.12); }
    if (this.fitted !== c.inner) this.furnish(c); if (this.cabin) { this.cabin.userData.rays = mine && !c.ajar ? undefined : false; /* with a door open it is part of what rays see of the car */ const near = this.near; this.cabin.visible = near; if (this.steering) this.steering.visible = near; }
  }
  /** Rain on its glass: as much as falls, unless there is a roof above it; in a tunnel the air soon blows it dry. Whoever drives has the wipers on, and lets them come to rest when it is over. */
  private rain(c: Car, time: number): void {
    const o = this.glass; if (!o) return; const g = this.fleet.g, sky = g.sky as { falling: number; snowing?: boolean }, w = (o.userData.rain ??= new Vector4(0, 0, -1, -1)) as Vector4, away = time - w.z, dt = Math.max(0, Math.min(0.1, away)), fall = sky.snowing ? 0 : sky.falling;
    if (fall <= 0 && w.x < 0.004 && w.w < 0) { w.set(0, 0, time, -1); return; } if (away > 1 || away < 0 || (this.looks = (this.looks + 1) % 15) === 1) this.roofed = !!g.world.ray(at3.copy(c.position).setY(c.position.y + 2.2), UP, 18, { people: false, vehicles: 'block', ignore: [c] }); /* its own roof is none: a bus is higher than that */
    const to = this.roofed ? 0 : fall, every = 1.75 - 0.8 * Math.min(1, Math.max(fall, w.x)); w.y = Math.min(1, Math.abs(c.speed) / 50); w.z = time;
    if (away > 1 || away < 0) { w.x = to; w.w = c.powered && !c.parked && to > 0.03 ? (time / every) % 1000 : -1; } // nobody has looked at it for a while: it is as it would be by now
    else { w.x += (to - w.x) * (1 - Math.exp(-dt / (to > w.x ? 0.5 : 1.1))); const on = c.powered && !c.parked && w.x > 0.03; if (on || w.w >= 0) { const next = Math.max(0, w.w) + dt / every; w.w = !on && Math.floor(next) > Math.floor(w.w) ? -1 : next % 1000; } }
    const k = this.kit, whole = k.model.parts.get('shell')!, works = w.w >= 0 && !!k.pane; if (works && k.bare === undefined) k.bare = withoutWipers(whole, k.pane!); // a bent body keeps what it has
    if (works && k.bare && this.body.geometry === whole) this.body.geometry = k.bare; else if (!works && k.bare && this.body.geometry === k.bare) this.body.geometry = whole;
  }
  private looks = 0; private roofed = false;
  /** Metres from the driver's eyes to the lens that is about to draw, on a divided screen. */
  away = 0;
  /** The same for one of several lenses: is it at the driver's own eyes? */
  through(eye: Vector3): void {
    const o = this.sitter, c = this.car, p = this.kit.data.points.eye_driver; if (!c || !p) return; this.away = at3.set(p[0]!, p[1]!, p[2]!).applyQuaternion(c.object.quaternion).add(c.object.position).distanceTo(eye); if (!o || !this.seat?.visible) return;
    const m = o.mesh.material as Material, plain = (m.userData.plain ?? m) as Material, looks = this.away < OWN_EYES; o.mesh.material = looks ? own(plain, c.spec.bike ? null : o.wide) : plain;
  }
  near = true;
  /** The camera is at the driver's own head: then only the arms are seen. */
  inside = false;
  /** Somebody of the people part drives. */
  manned = false;
}
/** The steering wheel of a kind taken apart, and its gear lever taken out of the cabin: once, before its first full model. */
function wheelIn(k: Kit): void { const g = k.model.parts.get('steering'), s = k.data.steering; if (g && k.cabin && s) k.wheelAt ??= wheelOf(g, s.at, s.axis); }
function leverIn(k: Kit): void { const g = k.model.parts.get('cabin'), l = k.data.lever; if (!l || !k.cabin || !g || k.stick) return; let c = cuts.get(g); if (!c) { cuts.set(g, (c = cut(g, l.box))); c[0]?.translate(-l.foot[0], -l.foot[1], -l.foot[2]); } if (c[0]) { k.stick = c[0]; k.kept = c[2]; k.model.parts.set('cabin', c[1]); } }
/** Cabins without their lever, for the next run. */
const cuts = new WeakMap<BufferGeometry, [BufferGeometry | null, BufferGeometry, Uint32Array]>();
const set = (m: Mesh, v: number): void => { const x = m.material as MeshStandardNodeMaterial, l = v * x.userData.nits; x.userData.level = l; x.emissiveIntensity = l * 0.3; };
/** Takes the triangles that lie wholly in a box out of a mesh: them, what is left, and which of the old triangles those are. */
function cut(g: BufferGeometry, box: readonly (readonly number[])[]): [BufferGeometry | null, BufferGeometry, Uint32Array] {
  const I = g.index!, P = g.attributes.position, [lo, hi] = box, ins = (i: number) => P.getX(i) > lo[0] && P.getX(i) < hi[0] && P.getY(i) > lo[1] && P.getY(i) < hi[1] && P.getZ(i) > lo[2] && P.getZ(i) < hi[2], a: number[] = [], b: number[] = [], kept: number[] = []; for (let t = 0; t < I.count; t += 3) { const q = [I.getX(t), I.getX(t + 1), I.getX(t + 2)]; if (q.every(ins)) a.push(...q); else { b.push(...q); kept.push(t / 3); } } if (!a.length) return [null, g, new Uint32Array(0)];
  const own = [...new Set(a)], to = new Map(own.map((v, i) => [v, i])), s = new BufferGeometry(); for (const k of Object.keys(g.attributes)) { const q = g.attributes[k] as BufferAttribute, out = new Float32Array(own.length * q.itemSize); own.forEach((v, i) => { for (let c = 0; c < q.itemSize; c++) out[i * q.itemSize + c] = q.getComponent(v, c); }); s.setAttribute(k, new BufferAttribute(out, q.itemSize)); } s.setIndex(a.map((v) => to.get(v)!)); const r = g.clone(); r.setIndex(b); return [s, r, Uint32Array.from(kept)];
}
/** A part of a full model of which some leaf takes something along: as what the model knows it (null for skins that lie on it), and whose its triangles are. */
interface Panel { m: Mesh; part: string | null; of: Uint8Array }
/** What opens on a kind, found when it is first needed. The lever is out of the cabin by then. */
function leavesOf(k: Kit): Leaves { if (!k.leaves) { leverIn(k); k.leaves = new Leaves(k.model.parts, k.data.doors, k.kept); } return k.leaves; }
/** Skins that lie on the metal, names, numbers, plates, belong to the leaf they lie on. */
function panelsOf(s: Shell): Panel[] {
  const k = s.kit, D = k.data.doors, P = k.model.parts, out: Panel[] = []; if (!D?.leaves.length) return out; const L = leavesOf(k), take = (m: Mesh | null | undefined, part: string | null, of: Uint8Array): void => { if (m && of.some((x) => x > 0)) out.push({ m, part, of }); };
  for (const [m, part] of [[s.paint, 'paint'], [s.body, 'shell'], [s.cabin, 'cabin'], [s.glass, 'glass'], ...[...s.lamps].map(([fn, l]) => [l, `lamp_${fn}`] as const)] as const) take(m, part, L.of(part));
  take(s.mirrors, null, Uint8Array.from(['mirror_in', 'mirror_l', 'mirror_r'].flatMap((q) => (P.has(q) ? [...L.of(q)] : []))));
  const boxes = D.leaves.map((_, i) => { const g = L.leaf('paint', i) ?? L.leaf('shell', i), b = g && new Box3(); if (g) for (const v of g.index!.array) b!.expandByPoint(at3.fromBufferAttribute(g.attributes.position as BufferAttribute, v)); return b; });
  for (const m of [s.plates, s.number, s.town]) { if (!m) continue; const g = m.geometry, I = g.index!, A = g.attributes.position as BufferAttribute; take(m, null, Uint8Array.from({ length: I.count / 3 }, (_, t) => { const p = new Vector3(); for (let c = 0; c < 3; c++) p.add(at3.fromBufferAttribute(A, I.getX(t * 3 + c))); p.divideScalar(3); return boxes.findIndex((b) => !!b && b.distanceToPoint(p) < 0.03) + 1; })); }
  return out;
}
function plateQuad(p: { at: number[]; n: number[]; up: number[]; w: number; h: number }): BufferGeometry {
  const n = new Vector3(...(p.n as [number, number, number])), up = new Vector3(...(p.up as [number, number, number])), r = up.clone().cross(n).normalize(), at = new Vector3(...(p.at as [number, number, number])).addScaledVector(n, 0.006), w = Math.min(p.w, 0.34) / 2, h = Math.min(p.h, 0.17) / 2, g = new BufferGeometry(), v = [[-w, -h], [w, -h], [w, h], [-w, h]].flatMap(([x, y]) => at.clone().addScaledVector(r, x).addScaledVector(up, y).toArray());
  g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array([...n.toArray(), ...n.toArray(), ...n.toArray(), ...n.toArray()]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2)); g.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1)); return g;
}

type Mode = { shell: Shell | null; /** Which page and place it has among the distant ones. */ page: Pool | null; slot: number; swap: number; far: boolean; ray: RayBody | null; cut: Cut; still: boolean };
/** Draws all vehicles: full models near the camera, instanced simple ones further off, and only lamps in the distance. */
export class Fleet {
  readonly plates = new Plates();
  readonly numbers = new Numbers();
  readonly signs = new Signs();
  readonly liveries = new Liveries();
  private boards = new Map<string, BufferGeometry | null>();
  /** Where this kind wears the name of a town, or its own. */
  sign(k: Kit): BufferGeometry | null { let g = this.boards.get(k.id); if (g === undefined) { const P = k.model.parts, D = k.data, all = D.town && !k.wear ? merge([P.get('paint'), P.get('shell')]) : null; this.boards.set(k.id, (g = all ? signSkin(all, D.town!) : D.title && !k.wear ? endSkin(P.get('paint')!, D.title.ends) : null)); } return g; }
  private skins = new Map<string, BufferGeometry | null>();
  /** Where this kind wears a race number, laid onto its own bodywork. */
  skin(k: Kit): BufferGeometry | null { let g = this.skins.get(k.id); if (g === undefined) { const P = k.model.parts, all = k.data.numbers && !k.wear ? merge([P.get('paint'), P.get('shell')]) : null; this.skins.set(k.id, (g = all ? numberSkin(all, k.data.numbers as NumberSpec) : null)); } return g; }
  readonly plateMat: Material;
  private v: Vehicles;
  private kits = new Map<string, Kit | null>();
  private modes = new Map<Car, Mode>();
  private spare: Shell[] = [];
  private limbo = new Group();
  private dots: { head: Dots; tail: Dots; brake: Dots; left: Dots; right: Dots; red: Dots; blue: Dots } | null = null;
  private beams: Lamp[] = [];
  private time = 0;
  get g(): Vehicles['g'] { return this.v.g; }
  /** How often a second a beacon's mirrors go round; slowly for whoever wants no flashes. */
  get turns(): number { return this.v.g.engine.flashes < 1 ? 0.5 : 1.75; }
  constructor(v: Vehicles) {
    this.v = v; this.limbo.position.y = AWAY; this.liveries.worn = () => v.all.flatMap((c) => (c.livery && !c.gone ? [[c.livery, c.data] as const] : [])); this.plates.worn = () => [...this.modes].flatMap(([c, m]) => (m.shell ? [[c.plate, c.data.plate ?? null] as const] : [])); this.limbo.name = 'parked models'; const m = new MeshStandardMaterial({ roughness: 0.4, map: this.plates.texture }); m.userData.surface = { retro: 0.9 }; this.plateMat = m;
  }

  /** `look` is the model's id, for wrecks with '|rusty' and the like behind it. */
  kit(look: string): Kit | null {
    let k = this.kits.get(look); if (k !== undefined) return k; const [id, w] = look.split('|'), wear = (w ?? null) as Wear | null;
    const it = this.v.assets.item(id), whole = this.v.assets.get<VehicleModel | null>(id, 'vehicle', 'vehicles.add'); if (!whole?.parts) { this.kits.set(look, null); return null; } let model = wear ? agedModel(wear, whole) : whole; const parts = new Map(model.parts); model = { ...model, parts }; /* its lever is taken out of the cabin: of this one, and not of the library's */ if (it.data?.livery) { for (const p of ['paint', 'far_paint']) if (parts.has(p)) parts.set(p, skinned(parts.get(p)!, it.data as VehicleData)); } const data = (wear ? agedData(wear, it.data as VehicleData) : it.data) as VehicleData;
    const T = model.tex, surf = (color: any, orm: any, nor: any, dirty: number, dash = false): MeshStandardNodeMaterial => { const m = new MeshStandardNodeMaterial({ color: 0x5a5a5a, roughness: 0.6, metalness: 0, side: 2 }), t = uv(); let deep: any = null; const o = orm ? texture(orm, t) : null, f = film.mul(dirty); let c = color ? texture(color, t).rgb : vec3(0.2);
      // Vinyl and hard plastic are nearly black under their skin: of the 3 to 6 per cent one measures of a dashboard most is the skin itself, and its grain swallows a part of that (`deep`). The light cloth of a headliner stays as it is.
      if (dash) { m.color.set(0x343434); const dark = float(1).sub(smoothstep(0.07, 0.2, dot(c, vec3(0.2126, 0.7152, 0.0722)))); c = min(c.mul(mix(vec3(1), insideOf, dark)), vec3(0.75)).mul(mx_noise_float(positionGeometry.mul(430)).mul(0.16).add(1)); deep = smoothstep(0.03, 0.01, dot(c, vec3(0.2126, 0.7152, 0.0722))).mul(0.6); c = c.div(float(1).sub(deep)); m.userData.surface = { dry: true }; }
      m.colorNode = mix(c, MUD, f); m.roughnessNode = mix(o ? max(o.g, 0.07) : float(0.6), float(0.88), f); if (dash) m.roughnessNode = mix(float(0.72), float(1), smoothstep(0.47, 0.58, m.roughnessNode)).mul(float(1).sub(shineOf.mul(0.6))); /* a cabin fills half the picture: what is smoother than 0.6 traces a reflection for each of its points, so only a game that asks for it pays for it */ m.metalnessNode = o ? o.b.mul(float(1).sub(f)) : float(0); if (deep) m.metalnessNode = max(m.metalnessNode, deep); if (nor) m.normalNode = normalMap(texture(nor, t), vec2(1, 1)); if (wear) { const a = aged(wear, m.colorNode, m.roughnessNode, m.metalnessNode, false); m.colorNode = a.color; m.roughnessNode = a.rough; m.metalnessNode = a.metal; if (wear === 'burnt') m.color.setRGB(0.09, 0.05, 0.03); } return m; };
    const pane = model.parts.get('glass') ? paneOf(model.parts.get('glass')!, it.data?.points?.eye_driver ?? [-0.35, 1.1, 0.2]) : null, glass = glassMaterial(pane, !this.v.g.engine.low);
    const mirror = new MeshStandardMaterial({ color: new Color(0.86, 0.87, 0.88), metalness: 1, roughness: 0.02 }); mirror.userData.surface = { dry: true }; const lamps = [...model.parts.keys()].filter((p) => p.startsWith('lamp_')).map((p) => p.slice(5)), overlay = lamps.includes('brake') && lamps.includes('tail') && it.data?.lamps?.brake && same(it.data.lamps.brake, it.data.lamps.tail);
    k = { id: look, recipes: {}, readying: null, ready: false, rays: new RayKit(model, data, wear, () => leavesOf(k!)), leaves: null, wear, data, model, shell: surf(T.color, T.orm, T.normal, 1), wheel: surf(T.color, T.orm, T.normal, 0.55), cabin: model.parts.has('cabin') ? surf(T.inColor, T.inOrm, T.inNormal, 0.12, true) : null, glass, mirror, paintMap: T.paint ?? null, hit: null, glassFrom: 1e9, lamps: overlay ? lamps.filter((l) => l !== 'brake') : lamps, pages: [], coat: null, rider: null, arm: null, ease: new Map(), wheelAt: null, stick: null, kept: null, apart: false, pieces: new Map(), pane, crew: (wear && wear !== 'rusty' ? [] : it.needs ?? []).filter((n) => /^(driver|rider)_/.test(n)).map((n) => this.v.assets.get<CrewModel | null>(n, 'crew', 'vehicles.add')).filter((c): c is CrewModel => !!c) }; const sleeve = (it.needs ?? []).find((n) => n.startsWith('arms_')); if (sleeve) k.arm = this.v.assets.get<ArmModel | null>(sleeve, 'sleeve', 'vehicles.add'); this.kits.set(look, k);
    const e = (data as VehicleData & { crewAt?: number[] }).crewAt ?? data.points.eye_driver; if (data.grips && k.crew.length && e) { const s = new Sitter(k.crew[0]); s.ride(data.grips, e, 0); k.rays.rider = k.rider = s.bake(e); }
    return k;
  }
  /** Sleeves, or somebody who wears them, by the name games use. */
  worn<T>(kind: 'sleeve' | 'crew', name: string): T | null { const all = this.v.assets.source.items, id = Object.keys(all).find((i) => all[i].kind === kind && all[i].data?.sleeves === name); return id ? this.v.assets.get<T | null>(id, kind, 'vehicles.add') : null; }
  /** Triangles for shots and looks: the distant model is close enough. */
  shape(id: string): TriMesh | null { const k = this.kit(id); if (!k) return null; /* made here if no picture has needed it yet: whether a shot hits must not depend on that */ if (!k.hit) { const P = k.model.parts, solid = merge([P.get('far_paint') ?? P.get('paint'), P.get('far_shell') ?? P.get('shell')]), all = merge([solid ?? undefined, P.get('far_glass') ?? P.get('glass')]); if (!all) return null; k.hit = TriMesh.of(all); k.glassFrom = solid!.index!.count / 3; } return k.hit; }
  isGlass(id: string, tri: number): boolean { return tri >= (this.kits.get(id)?.glassFrom ?? 1e9); }
  /** The same for a car with a door open: its body without any leaf (-1), or one leaf, in the space of the car as if it were shut. From which triangle on it is glass. */
  piece(id: string, leaf: number): { mesh: TriMesh; glass: number } | null {
    const k = this.kit(id); if (!k) return null; let p = k.pieces.get(leaf); if (p === undefined) { const L = leavesOf(k), of = (part: string) => (leaf < 0 ? L.rest(part) : L.leaf(part, leaf)) ?? undefined, solid = merge([of('paint'), of('shell')]), all = merge([solid ?? undefined, of('glass')]); k.pieces.set(leaf, (p = all && { mesh: TriMesh.of(all), glass: (solid?.index!.count ?? 0) / 3 })); } return p;
  }

  /** What rays need of a kind is made beside the game as soon as the first of it is there, far off. */
  private foresee(k: Kit): void { const c = this.v.all.find((x) => x.look === k.id), e = this.v.g.engine; if (c && e.foresee) for (const cut of ['closed', 'open'] as const) e.foresee(new Mesh(k.rays.shape(cut), k.rays.materials(c, null))); }
  /** A page with a free place. When all are taken another page is added, large enough for everybody who still stands there unseen. */
  private page(k: Kit): Pool {
    for (const p of k.pages) if (p.free.length) return p; if (!k.pages.length) this.foresee(k); let left = 0; for (const c of this.v.all) if (!c.gone && c.look === k.id && (this.modes.get(c)?.slot ?? -1) < 0) left++;
    const P = k.model.parts, size = Math.max(28, left), make = (g: BufferGeometry, m: Material): InstancedMesh => { const i = new InstancedMesh(g, m, size); i.instanceMatrix.setUsage(DynamicDrawUsage); i.frustumCulled = false; i.userData.solid = false; i.userData.rays = false; i.name = 'far ' + k.id; for (let n = 0; n < size; n++) i.setMatrixAt(n, parked); this.v.g.scene.add(i); return i; };
    const old = k.coat as MeshStandardNodeMaterial | null, paint = old ?? new MeshStandardNodeMaterial({ roughness: 0.16, metalness: 0, color: 0xffffff }), [cw, ch] = Liveries.SIZE, many = !!k.data.livery && this.liveries.ready(); if (!old) { k.coat = paint; if (k.paintMap) paint.map = k.paintMap; paint.colorNode = mix(many ? texture(this.liveries.sheet!, uv().mul(vec2(cw, ch)).add(attribute('cell', 'vec2'))).rgb : k.paintMap ? texture(k.paintMap, uv()).rgb : vec3(1), MUD.mul(2.2), clampN(film.mul(0.55), 0, 0.5)); if (k.wear && k.wear !== 'crashed') { const w = aged(k.wear, paint.colorNode, float(0.5), float(0), true); paint.colorNode = w.color; paint.roughnessNode = w.rough; } } let skin = P.get('far_paint') ?? P.get('paint')!; if (many) { skin = skin.clone(); const at = new InstancedBufferAttribute(new Float32Array(size * 2), 2); at.setUsage(DynamicDrawUsage); skin.setAttribute('cell', at); } const a = make(skin, paint); a.instanceColor = new InstancedBufferAttribute(new Float32Array(size * 3).fill(0.4), 3); a.instanceColor.setUsage(DynamicDrawUsage);
    const g = P.get('far_glass'), dark = (k.pages[0]?.glass?.material as Material | undefined) ?? new MeshStandardMaterial({ color: 0x07090a, roughness: 0.06 }), page: Pool = { paint: a, shell: make(P.get('far_shell') ?? P.get('shell')!, k.shell), glass: g ? make(g, dark) : null, number: this.farNumbers(k, make, size), rider: k.rider ? make(k.rider, k.crew[0].material) : null, free: Array.from({ length: size }, (_, i) => i), used: new Uint8Array(size), size, age: 0, ready: true }; k.pages.push(page);
    const e = this.v.g.engine, soon = e.opening || !e.expect ? [] : [page.paint, page.shell, page.glass, page.number, page.rider].flatMap((i) => (i ? [e.expect(i)] : [])); if (soon.length) { page.ready = false; void Promise.all(soon).then(() => { page.ready = true; }); } return page;
  }
  private farNumbers(k: Kit, make: (g: BufferGeometry, m: Material) => InstancedMesh, size: number): InstancedMesh | null { const s0 = this.skin(k), m0 = s0 && this.numbers.material; return s0 && m0 ? make(Numbers.room(s0.clone(), size), m0) : null; }
  /** The lowest free place, so that only as many are drawn as there are. */
  private seat(p: Pool): number { let k = 0; for (let i = 1; i < p.free.length; i++) if (p.free[i] < p.free[k]) k = i; const n = p.free[k]; p.free[k] = p.free[p.free.length - 1]; p.free.pop(); p.used[n] = 1; return n; }
  private put(p: Pool, slot: number, m: Matrix4, c?: Car): void { for (const i of [p.paint, p.shell, p.glass, p.number, p.rider]) if (i) { i.setMatrixAt(slot, i === p.rider && !(c && seated(c)) ? parked : m); i.instanceMatrix.needsUpdate = true; } }

  private mode(c: Car): Mode { let m = this.modes.get(c); if (!m) this.modes.set(c, (m = { shell: null, page: null, slot: -1, swap: 0, far: false, ray: null, cut: 'closed', still: false })); return m; }
  drop(c: Car): void { const m = this.modes.get(c); if (!m) return; if (m.shell) { m.shell.take(this.limbo); this.spare.push(m.shell); } if (m.slot >= 0) this.leave(m); m.ray?.drop(); this.modes.delete(c); }
  private leave(m: Mode): void { const p = m.page; if (p && m.slot >= 0) { this.put(p, m.slot, parked); p.used[m.slot] = 0; p.free.push(m.slot); } m.slot = -1; m.page = null; m.far = false; m.swap = 0; }
  /** Gives a car its place among the distant ones. */
  private sit(c: Car, m: Mode, k: Kit, size: Vector3): void { const p = (m.page = this.page(k)); m.slot = this.seat(p); this.tint(p, m.slot, c); this.put(p, m.slot, tmp.compose(c.object.position, c.object.quaternion, size), c); }
  end(): void { this.modes.clear(); this.spare.length = 0; this.asked.clear(); this.making = false; }
  /** Kinds whose full model has been seen to, and whether one is being made right now. */
  private asked = new Set<string>(); private making = false;
  private worked = false;
  /** May a full model of this kind be put together now? In a running game what it takes is worked out before, a part in each picture, or the game would stand still for the time of two. */
  private may(k: Kit): boolean {
    if (k.ready || this.v.g.engine.opening) return (k.ready = true); if (this.worked) return false; this.worked = true;
    k.readying ??= ((f: Fleet) => (function* () { f.sign(k); yield; f.skin(k); yield; wheelIn(k); yield; leverIn(k); })())(this); if (k.readying.next().done) k.ready = true; return k.ready;
  }
  /** What it takes to draw a kind with something open: worked out from the moment on when a game asks for the doors of one, a millisecond or two in each picture, more if one moves already; while a world is made, at once. */
  private apart(k: Kit, moves: boolean): void {
    const all = this.v.g.engine.opening, until = performance.now() + (moves ? 5 : 1.5); if (!all && !moves) this.worked = true; k.apart ||= this.parting(k); while (k.apart !== true) { if ((k.apart as Generator<void, void, void>).next().done) k.apart = true; else if (!all && performance.now() > until) return; }
  }
  private *parting(k: Kit): Generator<void, void, void> {
    const L = leavesOf(k), c = this.v.all.find((x) => x.look === k.id), e = this.v.g.engine; yield; yield* L.ahead(); const list = [k.rays.shape('parted')]; for (let i = 0; i < L.n; i++) { yield; const f = k.rays.flap(i); if (f) list.push(f); } if (c && e.foresee) for (const g of list) { yield; e.foresee(new Mesh(g, k.rays.materials(c, null))); }
  }
  private beforehand(look: string): void {
    this.asked.add(look); const k = this.kit(look), e = this.v.g.engine; if (!k || !e.expect || this.spare.some((s) => s.kit === k) || [...this.modes.values()].some((m) => m.shell?.kit === k)) return;
    const s = new Shell(k, this); this.limbo.add(s.group); this.spare.push(s); s.ready = s.group.visible = false; this.making = true; void e.expect(s.group).then(() => { s.ready = s.group.visible = true; if (!s.car) s.show(false); this.making = false; }); // whoever needs it before that gets it as it is, and the simple one stands in for it
  }

  frame(dt: number): void {
    const v = this.v, g = v.g, e = g.engine; this.time = v.time; this.worked = false; // of the game, not of the pictures: rain dries, lamps blink and turn while nobody films as well
    if (!this.limbo.parent) g.scene.add(this.limbo); const eyes = sightsOf(g).map((x) => ({ p: x.eye.position, z: x.view.electronics?.zoom ?? 1 })), driven = v.driven, played = (c: Car): boolean => driven.some((d) => d.car === c), dark = g.sky.night || g.sky.weather === 'fog' || g.sky.weather === 'storm';
    // While a world is made every kind of car in it gets its simple model ready, however far off it stands: wherever it is put later, it has that much of a body at once.
    if (e.opening) for (const c of v.all) { const k = c.gone ? null : this.kit(c.look); if (k && !k.pages.length) this.page(k); }
    // And whatever the game has put there itself is somebody one looks at: the full model of that kind is made beside the game as soon as it runs, one after the other, and not only when one of them is near already.
    else if (!this.making) { const c = v.all.find((x) => !x.gone && !x.extra && !this.asked.has(x.look)), k = c && this.kit(c.look); if (c && (!k || this.may(k))) this.beforehand(c.look); }
    for (const c of v.all) if (c.opens && !c.gone) { const k = this.kit(c.look); if (k && k.apart !== true && (c.ajar || e.opening || !this.worked)) this.apart(k, c.ajar > 0); }
    // ---- who is near enough for the full model
    order.length = 0; for (const c of v.all) { if (c.gone) continue; let d = 1e9; for (const y of eyes) d = Math.min(d, c.position.distanceTo(y.p) / Math.max(1, y.z)); c.away = played(c) ? -1 : d; order.push(c); } order.sort((a, b) => a.away - b.away);
    let given = 0; const heads: Car[] = [];
    for (const c of order) {
      const k = this.kit(c.look), off = c.away; if (!k) continue; const m = this.mode(c), want = (off < (m.shell ? FAR : NEAR) && given < MOST + driven.length) || (c.ajar !== 0 && off < AJAR), mine = played(c); if (want) given++;
      if (want && !m.shell && (mine || this.may(k))) { const i = this.spare.findIndex((s) => s.kit === k), s = i >= 0 ? this.spare.splice(i, 1)[0] : new Shell(k, this); s.give(c, this); m.shell = s; c.fresh.length = 0; const soon = i < 0 && !mine && !e.opening ? e.expect?.(s.group) : null; if (soon) { s.ready = s.group.visible = false; void soon.then(() => { s.ready = s.group.visible = true; }); } }
      if (m.shell) {
        const s = m.shell; if (c.jumped) { s.hidden = Math.max(s.hidden, 1); s.show(false); }
        s.near = off < 30 || !s.ready; if ((v.tick + c.object.id) % 20 === 0 || s.hidden > 0) s.manned = v.manned(c); if (mine) { const p = c.data.points.eye_driver; if (p) at.set(p[0], p[1], p[2]).applyQuaternion(c.object.quaternion).add(c.object.position); s.inside = !!p && eyes.some((y) => at.distanceTo(y.p) < OWN_EYES); } s.eyes3 = eyes.map((y) => y.p); s.update(this.time, mine, dark); if (s.ready && s.hidden > 0 && --s.hidden === 0) { s.show(true); if (m.slot >= 0) this.leave(m); }
        if (mine) { s.cockpit ??= new Cockpit(s, v); s.cockpit.update(c, dt, dark, s.inside); } else s.cockpit?.hide();
        if (!want && !s.ready) { s.take(this.limbo); this.spare.push(s); m.shell = null; } // gone before it was there: the simple one never left
        else if (!want) { // going away: the simple model takes its place inside the old one first
          if (m.swap === 0) { this.sit(c, m, k, small); m.swap = 1; } else if (m.swap === 1) { this.put(m.page!, m.slot, tmp.compose(c.object.position, c.object.quaternion, one), c); m.swap = 0; m.far = true; s.take(this.limbo); this.spare.push(s); m.shell = null; }
          continue;
        }
        else { m.swap = 0; if (m.slot >= 0 && s.hidden === 0) this.leave(m); } // turned back at the edge of the range
      }
      if (!m.shell || m.slot >= 0 || !m.shell.ready) {
        if (off > 1700) { if (m.slot >= 0) this.leave(m); continue; }
        if (m.slot < 0) { this.sit(c, m, k, tiny); m.far = true; m.still = false; } else if (!m.still || !c.body.asleep || c.jumped) { this.put(m.page!, m.slot, tmp.compose(c.object.position, c.object.quaternion, c.jumped ? tiny : one), c); m.still = c.body.asleep > 0 && !c.jumped; }
        if (off < CLOSE) m.page!.ready = true; // close to the lens nobody waits for what the card still lacks: two lamps with a driver between them and no car round him are worse than a moment's standstill
        if (off < 420 && c.lights !== 'off') heads.push(c);
      }
    }
    this.distant(order, dark); this.beamsFor(heads); this.forRays(order, played, dt); for (const c of order) c.jumped = false; order.length = 0;
    for (const k of this.kits.values()) for (const p of k?.pages ?? []) { let n = 0; for (let i = 0; i < p.size; i++) if (p.used[i]) n = i + 1; if (n && p.age++ === 0) n = p.size; /* the first picture reserves room for all */ else if (!n && e.opening) n = 1; /* and nobody is there yet, but what they look like has to be known */ for (const i of [p.paint, p.shell, p.glass, p.number, p.rider]) if (i) { i.count = n; i.visible = n > 0 && p!.ready; } }
  }
  /** One mesh for each car that is near enough to throw a shadow or show in a mirror. */
  private forRays(list: readonly Car[], played: (c: Car) => boolean, dt: number): void {
    const eyes = looksOf(this.v.g), blink = (this.time * 1.42) % 1 < 0.52;
    for (const c of list) {
      const m = this.modes.get(c), k = this.kits.get(c.look); if (!m || !k) continue; if (c.away > 420) { m.ray?.hide(); continue; } let d = Infinity; for (const l of eyes) d = Math.min(d, c.position.distanceToSquared(l.eye.position)); m.cut = c.ajar && k.apart === true ? 'parted' : played(c) && d < 36 ? 'fine' : k.rider ? (seated(c) ? 'closed' : 'open') : d < (m.cut === 'open' ? 81 : 49) ? 'open' : 'closed';
      const on = c.lights !== 'off', live = c.powered; (m.ray ??= new RayBody(k.rays, c, c.livery ? this.liveries.mini(c.livery, c.data) : null)).update(c, m.cut, dt, (l) => { if (!live) return 0; const e = 0.3 * EMIT[l].nits; if (l === 'head') return on || c.flashing ? e * (c.lights === 'high' || c.flashing ? 1.5 : 1) * (c.broken.has('head_l') && c.broken.has('head_r') ? 0 : 1) : 0; if (l === 'tail') return e * (c.braking ? 8 : on ? 1 : 0); if (l[0] === 'i') return blink && (c.indicator === 'both' || c.indicator === (l === 'indicator_l' ? 'left' : 'right')) ? e : 0; return c.beacon && (Math.floor(this.time * 4 * this.turns) % 2 === 0) === (l === 'beacon_l') ? e : 0; });
    }
  }
  private tint(p: Pool, i: number, c: Car): void { const k = this.kits.get(c.look)!, q = k.paintMap || c.livery ? [1, 1, 1] : paintOf(c.color).rgb; p.paint.instanceColor!.setXYZ(i, q[0], q[1], q[2]); p.paint.instanceColor!.needsUpdate = true; if (p.number) Numbers.dress(p.number.geometry, i, 1, c.number ?? 0, c.livery?.ink ?? '#f1eee5', c.livery?.edge ?? '#0f0f11', c.livery?.shift ?? 0); const s = p.paint.geometry.attributes.cell as InstancedBufferAttribute | undefined; if (s && c.livery) { const [u, v] = this.liveries.cell(c.livery, c.data); s.setXY(i, u, v); s.needsUpdate = true; } }

  /** Lamps of distant cars: small glowing discs. */
  private distant(list: readonly Car[], dark: boolean): void {
    const D = (this.dots ??= { head: new Dots(this.v, 'head', 160), tail: new Dots(this.v, 'tail', 160), brake: new Dots(this.v, 'brake', 96), left: new Dots(this.v, 'left', 24), right: new Dots(this.v, 'right', 24), red: new Dots(this.v, 'red', 12), blue: new Dots(this.v, 'blue', 12) });
    const fine = sightsOf(this.v.g).flatMap(({ eye, view }) => (view.camera && view.lighting ? [{ p: eye.position, px: (2 * Math.tan((view.camera.fov * Math.PI) / 360)) / view.lighting.height }] : [])); for (const d of Object.values(D)) d.begin(fine);
    const blink = (this.time * 1.42) % 1 < 0.52; void dark;
    for (const c of list) {
      const m = this.modes.get(c); if (!m || m.slot < 0 || (m.shell && m.shell.hidden === 0) || !c.powered) continue; const L = c.data.lamps, on = c.lights !== 'off', pair = (k: string, d: Dots, z: number) => { const a = L?.[k]; if (a?.length) d.add(c, a.length > 1 ? Math.abs(a[1][0]) : Math.max(0.3, a[0][3] / 2 - 0.1), a[0][1], a[0][2] + z * (a[0][5] / 2 + 0.03)); };
      if (on) { pair('head', D.head, -1); if (c.braking) pair(L?.brake ? 'brake' : 'tail', D.brake, 1); else pair('tail', D.tail, 1); } else if (c.braking) pair(L?.brake ? 'brake' : 'tail', D.brake, 1);
      if (blink && c.indicator !== 'off') { const p = c.data.points, w = c.plan.half - 0.12, y = p.ind_rl?.[1] ?? p.tail_l?.[1] ?? 0.7; if (c.indicator !== 'right') { D.left.one(c, -w, y, c.plan.to + 0.03); D.left.one(c, -w, y, c.plan.from - 0.03, true); } if (c.indicator !== 'left') { D.right.one(c, w, y, c.plan.to + 0.03); D.right.one(c, w, y, c.plan.from - 0.03, true); } }
      if (c.beacon && c.data.points.beacon_l) { const f = Math.floor(this.time * 4 * this.turns) % 2, p = c.data.points[f ? 'beacon_l' : 'beacon_r'] ?? c.data.points.beacon_l, d = c.data.beacons === 'us' && f ? D.blue : D.red; d.one(c, p[0], p[1] + 0.05, p[2] - 0.15, true); d.one(c, p[0], p[1] + 0.05, p[2] + 0.15); }
    }
    const soon = this.v.g.engine.opening && list.length > 0, lit = list.some((c) => c.data.beacons); for (const [k, d] of Object.entries(D)) d.finish(soon && (lit || (k !== 'red' && k !== 'blue')));
  }
  /** One real beam each for the nearest cars that are not drawn in full. */
  private beamsFor(cars: readonly Car[]): void {
    const n = Math.min(14, cars.length); while (this.beams.length < n) { const l = new Lamp({ kind: 'headlamp', lm: 1150, kelvin: 3150, radius: 0.3 }); l.userData.reckoned = true; this.v.g.scene.add(l); this.beams.push(l); }
    this.beams.forEach((l, i) => { const c = cars[i]; l.on = i < n; if (i >= n) return; const h = c.data.lamps?.head?.[0]; l.position.set(0, h?.[1] ?? 0.65, c.plan.from - 0.1).applyQuaternion(c.object.quaternion).add(c.object.position); l.quaternion.copy(c.object.quaternion); });
  }
  /** A wheel to carry about. */
  spareWheel(c: Car): Mesh | null { const k = this.kit(c.look), g = k?.model.parts.get('wheel'); if (!k || !g) return null; const m = new Mesh(g, k.wheel); m.name = 'wheel'; m.userData.rays = false; m.userData.solid = false; return m; }
  /** Where the shell's parts are, for whoever hangs things on them. */
  shellOf(c: Car): Shell | null { return this.modes.get(c)?.shell ?? null; }
}
const order: Car[] = [], tmp = new Matrix4(), one = new Vector3(1, 1, 1), small = new Vector3(0.9, 0.9, 0.9), tiny = new Vector3(0.02, 0.02, 0.02), parked = new Matrix4().makeTranslation(0, AWAY, 0);
const same = (a: number[][], b: number[][]): boolean => a.length === b.length && a.every((x, i) => Math.hypot(x[0] - b[i][0], x[1] - b[i][1], x[2] - b[i][2]) < 0.05 && Math.abs(x[3] - b[i][3]) < 0.08);

const at3 = new Vector3(), UP = new Vector3(0, 1, 0);
/** Somebody sits in it, though the game never put anybody there. */
const seated = (c: Car): boolean => c.player || (!c.parked && !c.wrecked && (c.driver !== null || c.rail !== null));

/** What a lens tells about a far lamp: where it is, and the angle one pixel of its picture covers, in radians. */
interface Fine { p: Vector3; px: number }
/** Glowing discs, instanced for the whole fleet: the lamps of whoever is too far away for the full model. */
class Dots {
  private mesh: InstancedMesh | null = null; private dim!: InstancedBufferAttribute; private v: Vehicles; private kind: string; private age = 0; private n = 0; private most: number; private fine: readonly Fine[] = [];
  constructor(v: Vehicles, kind: string, most: number) { this.v = v; this.kind = kind; this.most = most; }
  /** Made while the world is, or when the first one is needed. */
  private make(): InstancedMesh {
    const { v, kind, most } = this;
    const e = { head: EMIT.head, tail: EMIT.tail, brake: EMIT.brake, left: EMIT.indicator_l, right: EMIT.indicator_r, red: EMIT.beacon_r, blue: EMIT.beacon_l }[kind]!;
    const g = new CircleGeometry(kind === 'head' ? 0.085 : DISC, 8), ink = vec3(...e.color).mul(e.nits); if (kind === 'head') g.rotateY(Math.PI); g.setAttribute('dim', (this.dim = new InstancedBufferAttribute(new Float32Array(most).fill(1), 1))); this.dim.setUsage(DynamicDrawUsage);
    const m = new MeshStandardNodeMaterial({ color: 0x000000, roughness: 0.3 }); m.emissive.setRGB(...e.color); m.emissiveIntensity = e.nits * (e.beam ? 0.3 : 0.8); m.userData.surface = { lamp: true, noShadow: true, keen: !e.beam }; m.emissiveNode = ink.mul(attribute('dim', 'float')).mul(0.8); if (e.beam) { const f = max(dot(positionViewDirection, (TSL as any).normalView), 0); m.emissiveNode = ink.mul(pow(f, 30).mul(0.9).add(pow(f, 3).mul(0.05)).add(0.004)); }
    const o = new InstancedMesh(g, m, most); o.name = 'far lamps ' + kind; o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; o.userData.solid = false; o.userData.rays = false; for (let i = 0; i < most; i++) o.setMatrixAt(i, parked); v.g.scene.add(o); return o;
  }
  begin(fine: readonly Fine[]): void { this.n = 0; this.fine = fine; }
  /** The same lamp left and right. */
  add(c: Car, half: number, y: number, z: number): void { this.one(c, -half, y, z); this.one(c, half, y, z); }
  one(c: Car, x: number, y: number, z: number, front = false): void {
    if (this.n >= this.most) return; at.set(x, y, z).applyQuaternion(c.object.quaternion).add(c.object.position); turn.quaternion.copy(c.object.quaternion); if (front) turn.rotateY(Math.PI);
    // Smaller than a pixel it would come and go from picture to picture. So it never gets smaller, only weaker, though not as much as it should: the eye finds a red light a kilometre off, and so shall a driver.
    let f = 1; if (this.kind !== 'head' && this.fine.length) { f = 9; for (const q of this.fine) f = Math.min(f, Math.max(1, (q.p.distanceTo(at) * q.px * 1.2) / (2 * DISC))); }
    const o = (this.mesh ??= this.make()); this.dim.setX(this.n, 1 / f); o.setMatrixAt(this.n++, tmp.compose(at, turn.quaternion, wide.set(f, f, 1)));
  }
  /** `soon`: some will be needed, and nobody shall wait for them when somebody brakes for the first time: they are shown, out of sight, while the world is made. */
  finish(soon = false): void { if (soon) this.mesh ??= this.make(); const o = this.mesh; if (!o) return; o.visible = this.n > 0 || soon; if (!this.n) { if (soon) o.count = 1; return; } for (let i = this.n; i < this.most && this.age === 0; i++) o.setMatrixAt(i, parked); o.count = this.age++ ? this.n : this.most; o.instanceMatrix.needsUpdate = this.dim.needsUpdate = true; }
}
/** Radius of a far lamp, metres. */
const DISC = 0.1;
const at = new Vector3(), wide = new Vector3(), turn = new Object3D();
export type { Shell };
