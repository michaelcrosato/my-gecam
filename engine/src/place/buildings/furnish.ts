import { Box3, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { Random } from '../../core/random.ts';
import type { LampOptions } from '../../light/lamps.ts';
import type { Opening } from '../../props/opens.ts';
import { TAKEN } from '../../props/taken.ts';
import { TriMesh } from '../../world/trimesh.ts';
import type { Look } from './look.ts';
import { cellOf } from './look.ts';
import type { Builder, Drawn, Solids, V3 } from './mesh.ts';
import type { Plan, PlanRoom } from './plan.ts';
import type { WindowPlace } from './shell.ts';
import { type Edge, Space, type Spot, type WallWish } from './space.ts';
import type { Mains, RoomLamp } from './system.ts';
import { Things, type Wood } from './things.ts';

export type State = 'tidy' | 'lived_in' | 'squalid' | 'abandoned' | 'christmas' | 'birthday';
/** How much lies about, and how worn everything is. */
export const STATES: Record<State, { clutter: number; age: number; broken: number }> = {
  tidy: { clutter: 0.3, age: 0.15, broken: 0 }, lived_in: { clutter: 0.7, age: 0.35, broken: 0 }, squalid: { clutter: 1, age: 0.75, broken: 0.05 },
  abandoned: { clutter: 1, age: 1, broken: 0.5 }, christmas: { clutter: 0.7, age: 0.25, broken: 0 }, birthday: { clutter: 0.75, age: 0.25, broken: 0 },
};
type P2 = { x: number; z: number };
const RAD = Math.PI / 180;
const tops = new WeakMap<object, { t: TriMesh; m: Mesh }[]>();

/** What burns by itself: no wall switch works it, no power cut puts it out. */
const FLAMES = /candle|oil_lamp|kerosene|camping|stove|heater_oil|campfire/;
/** Everything a room needs to furnish itself. */
export class Room {
  readonly g: Game; readonly plan: Plan; readonly index: number; readonly info: PlanRoom; readonly look: Look; readonly r: Random; readonly space: Space; readonly t: Things; readonly b: Builder; readonly solids: Solids; readonly zone: Object3D;
  readonly state: State; readonly clutter: number; readonly age: number; readonly night: boolean; readonly y: number; readonly height: number;
  readonly windows: WindowPlace[];
  readonly lamps: RoomLamp[] = [];
  readonly spots: Record<string, V3> = {};
  readonly tall: Spot[] = [];
  /** Places behind furniture where somebody crouching is not seen from the door. `facing` looks over it. */
  readonly behind: { kind: 'behind the sofa' | 'behind the bed'; x: number; z: number; facing: number }[] = [];
  readonly tvs: { lamp: any; seed: number }[] = [];
  readonly mains: Mains;
  /** Does the light burn at night? */
  readonly lit: boolean;
  /** `lights: 'off'`: not by day either. */
  readonly unlit: boolean;
  /** Library furniture with doors and drawers stands here as what opens (`g.props.opens`), and these are they. */
  readonly opens: boolean; readonly openings: Opening[] = [];
  private zoneName: string;
  /** Lets the same helpers place things in the open air, `drop` metres below this floor. */
  outdoors(zone: Object3D, name: string, drop: number, fn: () => void): void { const old = [this.zone, this.zoneName, this.y] as const, me = this as any; me.zone = zone; me.zoneName = name; me.y = this.y - drop; try { fn(); } finally { [me.zone, me.zoneName, me.y] = old; } }

  constructor(o: { g: Game; plan: Plan; index: number; look: Look; rng: Random; b: Builder; solids: Solids; zone: Object3D; zoneName: string; state: State; clutter?: number; night: boolean; windows: WindowPlace[]; lit: boolean; unlit: boolean; height?: number; mains: Mains; opens?: boolean }) {
    this.opens = o.opens ?? false;
    this.mains = o.mains; this.unlit = o.unlit;
    this.g = o.g; this.plan = o.plan; this.index = o.index; this.info = o.plan.rooms[o.index]; this.look = o.look; this.r = o.rng; this.b = o.b; this.solids = o.solids; this.zone = o.zone; this.zoneName = o.zoneName; this.state = o.state; this.night = o.night; this.windows = o.windows; this.lit = o.lit;
    this.clutter = o.clutter ?? STATES[o.state].clutter; this.age = STATES[o.state].age;
    const L = o.plan.levels[this.info.level]; this.y = L.y; this.height = o.height ?? L.height;
    this.space = new Space(o.plan, o.index, o.rng.fork('floor')); this.t = new Things(o.b, o.look, o.rng.fork('things'), this.age); this.t.poor = o.state === 'squalid' || o.state === 'abandoned';
  }
  has(id: string): boolean { return this.look.has(id); }
  pick(ids: readonly string[]): string | null { return this.look.pick(ids, this.r); }
  chance(p: number): boolean { return this.r.chance(p); }

  // ---------------------------------------------------------------- putting things down
  /** Library model at a place in the room. */
  /** A rug on the floor, `share` of its real size: the oriental one or, about 1990, the one with shapes. */
  rug(x: number, z: number, facing: number, share = 1, modern = false): void {
    const id = modern && this.look.has('flat_rug_90s') ? 'flat_rug_90s' : 'flat_rug_red';
    if (!this.look.has(id)) return;
    const [w, d] = id === 'flat_rug_red' ? [2.7 * share, 1.8 * share] : [2.1 * share, 2.1 * share], fade = 1 - this.age * 0.35;
    this.b.zone = this.zoneName;
    this.at({ x, z, facing }, () => this.b.tinted(fade, () => { const m = this.look.print(id, { rough: 0.95 }); this.b.box(m, -w / 2, 0, -d / 2, w / 2, 0.009, d / 2, 'xXzZ'); this.b.lying(m, 0, 0.0095, 0, w, d); }));
  }
  /** Upholstery in one of the library's fabrics over a plain seat. */
  cover(seat: Object3D | null, fabric: string): void { if (!seat || !this.look.has(fabric)) return; seat.traverse((o) => { const m = o as Mesh; if (m.isMesh) m.material = this.look.covered(m.material as any, fabric); }); }
  /** Library things standing in the room, solid ones. */
  readonly props: Object3D[] = [];
  add(id: string | null, x: number, z: number, facing: number, o: { y?: number; solid?: any; lit?: boolean; scale?: number; tilt?: number } = {}): Object3D | null {
    if (!id || !this.has(id)) return null;
    if (this.opens && Object.hasOwn(TAKEN, id) && !o.tilt) { const it = this.g.props.opens(id, { on: this.zone, at: [x, this.y + (o.y ?? 0), z], facing, scale: o.scale ?? 1 /* nightstands are a little smaller here */ }); it.lit(this.mains); (o.solid !== false ? this.props : this.loose).push(it.object); this.openings.push(it); return it.object; }
    const m = this.g.props.add(id, { on: this.zone, at: [x, this.y + (o.y ?? 0), z], facing, scale: o.scale ?? 1, tilt: o.tilt ?? 0, ...(o.solid !== undefined ? { solid: o.solid } : {}), lit: o.lit ?? false });
    (o.solid !== false ? this.props : this.loose).push(m);
    const flame = FLAMES.test(id), screen = !!this.look.prefab(id).item.data?.screen;
    for (const lamp of m.userData.lamps ?? []) { if (o.lit) lamp.on = true; if (!flame) this.mains.wire(lamp); if (!screen) this.lamps.push({ lamp, level: 1, works: true, own: flame }); }
    return m;
  }
  size(id: string): [number, number, number] { return (this.look.prefab(id).size ?? [1, 1, 1]) as [number, number, number]; }
  /** Library model against a wall. */
  wall(id: string | null, o: WallWish & { lit?: boolean; turn?: number; w?: number; d?: number; solid?: any } = {}): Spot | null {
    if (!id || !this.has(id)) return null;
    const [w, h, d] = this.size(id), s = this.space.wall(o.w ?? w + 0.04, o.d ?? d, h, o);
    if (!s) return null;
    const turn = o.turn ?? this.r.bell(this.age * 1.5), q = this.within(s, id, turn); s.x = q.x; s.z = q.z;
    this.add(id, s.x, s.z, s.facing + turn, { lit: o.lit, solid: o.solid });
    this.tall.push(s); if (/stove|range|heater|radiator|fireplace/.test(id) && s.edge) this.hot.push({ e: s.edge, s: s.s, w: s.w, h });
    return s;
  }
  /** Something made in code against a wall, with a solid box round it. */
  made(w: number, d: number, h: number, o: WallWish & { surface?: string; solid?: boolean }, fn: () => void): Spot | null {
    const s = this.space.wall(w, d, h, o);
    if (!s) return null;
    this.at(s, fn);
    if (o.solid !== false) this.block(s, o.surface ?? 'wood');
    this.tall.push(s);
    return s;
  }
  at(s: { x: number; z: number; facing: number }, fn: () => void, y = 0): void { this.b.zone = this.zoneName; this.b.at(s.x, this.y + y, s.z, s.facing - 180, fn); }
  block(s: Spot, surface = 'wood', h = s.h): void { const a = Math.abs(Math.sin((s.facing - 180) * RAD)), c = Math.abs(Math.cos((s.facing - 180) * RAD)), w = (s.w * c + s.d * a) / 2, d = (s.w * a + s.d * c) / 2; this.solids.box(surface, s.x - w, this.y, s.z - d, s.x + w, this.y + h, s.z + d); }
  /** A point given in the furniture's own directions: x to its right hand side as seen from the front, z forwards. */
  from(s: { x: number; z: number; facing: number }, dx: number, dz: number): P2 { const a = (180 - s.facing) * RAD, c = Math.cos(a), n = Math.sin(a); return { x: s.x + dx * c + dz * n, z: s.z - dx * n + dz * c }; }
  /** Small things standing on furniture. */
  on(s: { x: number; z: number; facing: number }, height: number, dx: number, dz: number, turn: number, fn: () => void): void { const p = this.from(s, dx, dz); this.stands(p, height, () => this.at({ x: p.x, z: p.z, facing: s.facing + turn }, fn, height)); }
  put(id: string | null, s: { x: number; z: number; facing: number }, height: number, dx: number, dz: number, turn = 0, o: { lit?: boolean } = {}): Object3D | null { const f = this.from(s, dx, dz), p = id && this.has(id) ? this.within({ ...f, facing: s.facing }, id, turn) : f; let m: Object3D | null = null; this.stands(p, height, () => { m = this.add(id, p.x, p.z, s.facing + turn, { y: height, solid: false, lit: o.lit }); }); return m; }
  /** What stands on something, and where: drawn, put there or shining. */
  private readonly small: { x: number; z: number; y: number; drawn: Drawn; from: number; to: number; lamps: RoomLamp[] }[] = [];
  /** Library things that stand on other things. */
  private readonly loose: Object3D[] = [];
  private stands(p: P2, y: number, fn: () => void): void { const from = this.loose.length, n = this.lamps.length, drawn = this.b.noted(fn); this.small.push({ x: p.x, z: p.z, y, drawn, from, to: this.loose.length, lamps: this.lamps.slice(n) }); }
  /** Takes a library thing out of the room again, and with it everything that stands on it: no bowl stays behind in the air. Says how much floor it leaves, in square metres. */
  takeAway(o: Object3D): number {
    const k = new Box3().setFromObject(o).applyMatrix4(new Matrix4().copy(this.zone.matrixWorld).invert()); this.g.world.remove(o); o.removeFromParent();
    for (const q of this.small) if (q.x > k.min.x && q.x < k.max.x && q.z > k.min.z && q.z < k.max.z && this.y + q.y > k.max.y - 0.3 && this.y + q.y < k.max.y + 0.1) {
      this.b.erase(q.drawn); q.y = -9; for (const m of this.loose.slice(q.from, q.to)) { this.g.world.remove(m); m.removeFromParent(); }
      for (const l of q.lamps) { const i = this.lamps.indexOf(l); if (i < 0) continue; this.lamps.splice(i, 1); l.lamp.on = false; this.mains.unwire(l.lamp); l.lamp.removeFromParent(); }
    }
    return (k.max.x - k.min.x) * (k.max.z - k.min.z);
  }
  /** Height of a library model's surface under a point of its own. */
  top(id: string, dx = 0, dz = 0, below = 9): number {
    const p = this.look.prefab(id);
    let l = tops.get(p);
    if (!l) { l = []; p.scene.updateMatrixWorld(true); p.scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) l!.push({ t: TriMesh.of(m.geometry), m }); }); tops.set(p, l); }
    let best = 0;
    const out = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, a = new Vector3(), d = new Vector3();
    for (const { t, m } of l) { const inv = m.matrixWorld.clone().invert(); a.set(dx, below, dz).applyMatrix4(inv); d.set(dx, below - 1, dz).applyMatrix4(inv).sub(a); const k = d.length(); d.multiplyScalar(1 / k); if (t.ray(a.x, a.y, a.z, d.x, d.y, d.z, 99, out)) best = Math.max(best, below - out.t / k); }
    return best;
  }
  /** Where people sit a seat is rubbed dark in the middle, and the arms where hands lie. Each mark follows the cushion under it; where there is none, there is no mark. */
  sat(id: string, at: { x: number; z: number; facing: number }): void {
    const a = this.age, seat = this.look.worn('path'), arm = this.look.worn('hands'); if (a < 0.25 || !seat || !arm) return;
    const r = this.r.fork(`sat ${id}`), [w, , d] = this.size(id), n = Math.max(1, Math.round((w - 0.35) / 0.62)), N = 6;
    const lay = (m: typeof seat, x: number, z: number, wide: number, long: number, low: number, high: number): void => {
      const h = Array.from({ length: (N + 1) ** 2 }, (_, i) => this.top(id, x + ((i % (N + 1)) / N - 0.5) * wide, z + (0.5 - Math.floor(i / (N + 1)) / N) * long, high)); if (Math.min(...h) < low || Math.max(...h) - Math.min(...h) > 0.13) return;
      this.at(at, () => this.b.sheet(m.material, N, N, (u, v) => [x + (u - 0.5) * wide, h[Math.round(v * N) * (N + 1) + Math.round(u * N)] + 0.004, z + (0.5 - v) * long], (u, v) => [m.at[0] + (m.at[2] - m.at[0]) * u, m.at[3] + (m.at[1] - m.at[3]) * v]));
    };
    this.b.tinted(0.62 - 0.25 * a, () => { // grease: darker than what feet leave on a carpet
      for (let i = 0; i < n; i++) if (r.chance(0.55 + 0.45 * a)) lay(seat, ((i - (n - 1) / 2) * (w - 0.34)) / n + r.bell(0.02), d * 0.08, 0.44, 0.44, 0.28, 0.62);
      for (const e of [-1, 1]) if (r.chance(0.3 + 0.7 * a)) for (const k of [0.09, 0.13]) lay(arm, e * (w / 2 - k), d * 0.2, 0.1, 0.24, 0.45, 0.85);
    });
  }
  /** A handful of things spread over a flat top w x d. */
  strew(s: { x: number; z: number; facing: number }, height: number, w: number, d: number, list: readonly (() => void)[], o: { size?: number; cx?: number; cz?: number } = {}): void {
    const used: [number, number][] = [], gap = o.size ?? 0.17;
    for (const fn of list) for (let k = 0; k < 24; k++) { const x = (o.cx ?? 0) + this.r.range(-w / 2, w / 2), z = (o.cz ?? 0) + this.r.range(-d / 2, d / 2); if (used.some(([a, b]) => Math.hypot(a - x, b - z) < gap)) continue; used.push([x, z]); this.on(s, height, x, z, this.r.bell(18), fn); break; }
  }
  /** Something on a wall: x runs to the right of who looks at it, y = 0 is the floor. */
  hang(e: Edge, s: number, fn: () => void): void { const along = e.axis === 'x', facing = along ? (e.sign > 0 ? 180 : 0) : e.sign > 0 ? 90 : 270; this.at({ x: along ? s : e.plane, z: along ? e.plane : s, facing }, fn); }
  hangModel(id: string | null, e: Edge, s: number, y: number): Object3D | null { const along = e.axis === 'x'; return this.add(id, along ? s : e.plane + 0.004 * e.sign, along ? e.plane + 0.004 * e.sign : s, along ? (e.sign > 0 ? 180 : 0) : e.sign > 0 ? 90 : 270, { y, solid: false }); }
  light(x: number, y: number, z: number, o: LampOptions & { bare?: boolean }, on: boolean, works = true): RoomLamp { const lamp = this.g.light.lamp(o as LampOptions); lamp.position.set(x, this.y + y, z); lamp.on = on && works; this.mains.wire(lamp); this.zone.add(lamp); const q: RoomLamp = { lamp, level: 1, works }; this.lamps.push(q); return q; }

  /** The place nearest to this one that has a ceiling over it: over stairs there is a hole, and a lamp would hang in mid-air. Where the room is nothing but stairs it hangs from the next ceiling, `up` metres higher. */
  private under(x: number, z: number): { x: number; z: number; up: number } {
    const free = (px: number, pz: number): boolean => this.plan.at(this.info.level, px, pz) === this.index && !this.plan.stairs.some(({ level, rect: [x0, z0, x1, z1] }) => level === this.info.level && px > x0 - 0.3 && px < x1 + 0.3 && pz > z0 - 0.3 && pz < z1 + 0.3); if (free(x, z)) return { x, z, up: 0 };
    const { levels } = this.plan, { level } = this.info, { x0, z0, x1, z1 } = this.space; let best = { x, z, up: levels[level + 1] ? levels[level + 1].y - levels[level].y : 0 }, near = Infinity; for (let px = x0 + 0.35; px <= x1 - 0.35 + 1e-6; px += 0.1) for (let pz = z0 + 0.35; pz <= z1 - 0.35 + 1e-6; pz += 0.1) { const d = Math.hypot(px - x, pz - z); if (d < near && free(px, pz)) { near = d; best = { x: px, z: pz, up: 0 }; } } return best;
  }
  // ---------------------------------------------------------------- parts every kind of room shares
  ceilingLamp(kind: 'bulb' | 'globe' | 'shade' | 'dish' | 'tube', o: { lm?: number; kelvin?: number; x?: number; z?: number; on?: boolean; turn?: number } = {}): void {
    const s = this.space, { x, z, up } = this.under(o.x ?? (s.x0 + s.x1) / 2, o.z ?? (s.z0 + s.z1) / 2), high = this.height + up, works = !(this.state === 'abandoned') && !(this.age > 0.6 && this.chance(0.25)), on = o.on ?? this.lit;
    if (this.plan.at(this.info.level, x, z) !== this.index) return;
    let down = 0;
    this.at({ x, z, facing: 180 + (o.turn ?? 0) }, () => { down = this.t.hanging(kind); }, high);
    if (this.state === 'abandoned' && kind !== 'tube') return;
    const lm = o.lm ?? { bulb: 780, globe: 850, shade: 800, dish: 900, tube: 2900 }[kind];
    if (kind === 'tube') { const l = this.light(x, high + down, z, { kind: 'tube', lm, kelvin: o.kelvin ?? 4100, size: 1.18 }, on, works); l.lamp.rotation.y = -(o.turn ?? 0) * RAD; if (this.age > 0.6 && this.chance(0.4)) l.lamp.flicker = 0.35; } else { const l = this.light(x, high + down, z, { kind: 'bulb', lm, kelvin: o.kelvin ?? 2680, radius: kind === 'bulb' ? 0.03 : 0.045 }, on, works); if (this.age > 0.6 && this.chance(0.12)) l.lamp.flicker = 0.2; }
  }
  /** Standing or table lamp made in code; `s` where it stands, `height` of the table under it. */
  smallLamp(s: { x: number; z: number; facing: number }, height: number, dx = 0, dz = 0, floor = false): void { let up = 0; const p = this.from(s, dx, dz); this.stands(p, floor ? -9 : height, () => { this.at({ ...p, facing: s.facing }, () => { up = floor ? this.t.floorLamp() : this.t.tableLamp(); }, height); this.light(p.x, height + up, p.z, { kind: 'bulb', lm: floor ? 900 : 560, kelvin: 2620, radius: 0.032 }, this.chance(0.85) && this.lit); }); }
  /** A television: the set, its light and its picture. */
  television(s: { x: number; z: number; facing: number }, height: number, dx: number, dz: number, on: boolean, id = this.pick(this.age > 0.5 ? ['tv_wood_70s', 'tv_portable_80s', 'tv_crt_90s', 'tv_wood_dark'] : ['tv_crt_90s', 'tv_wood_dark', 'tv_wood_70s'])): void {
    if (!id) return;
    this.put(id, s, height, dx, dz, this.r.bell(4), { lit: false }); // its light comes below, with a picture and a flicker
    const data = this.look.prefab(id).item.data?.screen as { at: V3; size: [number, number]; bulge?: number } | undefined, bulge = data?.bulge ?? 0.012, show = this.r.int(0, 7), seed = this.r.range(0, 99); // drawn even when it is off, so that a room looks the same at any hour
    if (!data || !on || this.state === 'abandoned') return;
    const p = this.from(s, dx + data.at[0], dz + data.at[2]), y = height + data.at[1], [w, h] = data.size, still = cellOf(show, 3, 3, 0.03), glow = this.look.screen('sheet_tv', `${this.mains.id} ${this.index} ${this.tvs.length}`);
    this.stands(this.from(s, dx, dz), height, () => {
    this.at({ ...p, facing: s.facing }, () => this.b.sheet(glow, 10, 8, (u, v) => [(u - 0.5) * w, y + (v - 0.5) * h, bulge * (1 - ((u - 0.5) * 2) ** 2) * (1 - ((v - 0.5) * 2) ** 2) + 0.004], (u, v) => [still[0] + (still[2] - still[0]) * u, still[3] + (still[1] - still[3]) * v]));
    const l = this.light(p.x, y, p.z, { kind: 'panel', lm: 170, kelvin: 8200, size: [w, h], bare: true }, true), a = (180 - s.facing) * RAD;
    l.lamp.position.x += Math.sin(a) * 0.03; l.lamp.position.z += Math.cos(a) * 0.03; l.lamp.rotation.y = a + Math.PI;
    l.own = true; this.mains.glow(glow, 60, l.lamp); this.tvs.push({ lamp: l.lamp, seed });
    });
  }
  curtains(cloth: string | null, o: { shut?: number; net?: boolean; long?: boolean; tint?: string; lets?: number } = {}): void {
    const net = o.net ? this.look.cloth(null, { tint: '#efece2', lets: 0.42, thin: 0.5, net: true }) : null, m = this.look.cloth(cloth, { tint: o.tint, lets: o.lets ?? 0.05, thin: 0.4, age: this.age * 0.8 });
    for (const w of this.windows) { const e = this.edgeAt(w), s = w.wall.axis === 'x' ? w.x : w.z, bottom = w.y - w.height / 2 - this.y, top = w.y + w.height / 2 - this.y, by = (t: Spot, more = 0): boolean => t.edge === e && Math.abs(t.s - s) < (t.w + w.width) / 2 + more, floor = Math.max((o.long ?? this.chance(0.5)) && !this.tall.some((t) => by(t)) ? 0.03 : bottom - 0.16, ...this.tall.map((t) => (by(t, 0.06) && t.h < top - 0.3 ? t.h + 0.02 : 0))); /* behind the head of a bed one sees no more of them */ if (e) this.hang(e, s, () => { for (const [a, b] of this.t.curtains(w.width, top + 0.12, floor, m, o.shut ?? this.r.range(0.25, 0.5), { net })) w.veil.cloth.push([a, b, floor, top + 0.12]); w.veil.net ||= !!net; }); }
  }
  blinds(o: { drop?: number; tilt?: number } = {}): void { for (const w of this.windows) { const e = this.edgeAt(w); if (e) this.hang(e, w.wall.axis === 'x' ? w.x : w.z, () => { const W = w.width + 0.04, top = w.y + w.height / 2 - this.y + 0.02, h = w.height + 0.05, drop = o.drop ?? this.r.range(0.4, 1), tilt = o.tilt ?? this.r.range(0.2, 1.1); this.t.blind(W, top, h, drop, tilt); if (tilt > 0.6) w.veil.cloth.push([-W / 2, W / 2, top - h * drop, top]); /* flatter slats leave more than half of the view */ }); } }
  edgeAt(w: WindowPlace): Edge | null { const s = w.wall.axis === 'x' ? w.x : w.z; return this.space.edges.find((e) => e.axis === w.wall.axis && Math.abs(e.plane - w.wall.c) < 0.09 && s > e.a && s < e.b) ?? null; }
  /** Pictures on the walls, over furniture first. */
  pictures(n: number, kinds: readonly ('paintings' | 'photos' | 'drawings' | 'covers')[] = ['paintings', 'photos']): void {
    const had = new Set<string>(), another = (kind: string, j: number, all: readonly number[]): number => { for (let k = 0, at = all.indexOf(j); k < all.length; k++) { const q = all[(at + k) % all.length]!; if (!had.has(`${kind} ${q}`)) { had.add(`${kind} ${q}`); return q; } } return -1; }; // no picture hangs twice in one room: when all are up, the wall stays bare
    for (let i = 0; i < n; i++) {
      const kind = this.r.pick(kinds), w = kind === 'photos' ? this.r.range(0.16, 0.3) : kind === 'drawings' ? 0.22 : this.r.range(0.34, 0.72), h = kind === 'photos' ? w * 1.27 : kind === 'drawings' ? 0.29 : w * this.r.range(0.72, 0.8), y = this.r.range(1.48, 1.66) + (kind === 'drawings' ? -0.25 : 0), p = this.space.wished(w + 0.06, y - h / 2 - 0.05, y + h / 2 + 0.05, this.tall);
      if (!p) return;
      const crooked = this.r.bell(0.01 + this.age * 0.02) + (this.t.poor && this.t.r.chance(0.4) ? this.t.r.pick([-1, 1]) * this.t.r.range(0.06, 0.17) : 0), j = kind === 'photos' ? another(kind, this.r.int(7, 10), [7, 8, 9, 10]) : kind === 'drawings' ? another(kind, this.r.int(5, 7), [5, 6, 7]) : another('paintings', this.r.pick([0, 1, 2, 3, 4, 5, 6, 11]), [0, 1, 2, 3, 4, 5, 6, 11]);
      const it = this.b.noted(() => this.hang(p.edge, p.s, () => { const i = kind === 'covers' ? another(kind, this.r.int(8, 15), [8, 9, 10, 11, 12, 13, 14, 15]) : j, frame = kind === 'drawings' || kind === 'covers' ? 'none' : this.r.pick(['wood', 'wood', 'gold', 'thin'] as const); if (i >= 0) this.b.with(spin(y, crooked), () => this.t.picture(kind === 'drawings' ? 'papers' : kind === 'covers' ? 'covers' : 'paintings', i, w, h, y, frame)); })); if (p.none) this.b.erase(it);
    }
  }
  /** Stains, scuffs and worse, by age. */
  dirt(): void {
    const a = this.age, n = a < 0.3 ? 1 : a < 0.6 ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const e = this.r.pick(this.space.edges.filter((q) => q.b - q.a > 0.8));
      if (!e) break;
      const kind = this.r.pick(a > 0.6 ? [0, 1, 2, 3, 4, 5, 6, 6, 8, 8] : [3, 6, 6, 5]), low = kind === 6 || kind === 3, w = this.r.range(0.25, a > 0.6 ? 1.1 : 0.4), y = kind === 0 || kind === 2 ? this.height - w * 0.45 : low ? this.r.range(0.3, 1.2) : this.r.range(0.4, 2), s = this.r.range(e.a + w / 2, Math.max(e.a + w / 2 + 0.01, e.b - w / 2));
      if ([...e.doors, ...e.windows.map((q) => [q.a, q.b])].some(([p, q]) => s + w / 2 > p && s - w / 2 < q)) continue;
      this.hang(e, s, () => this.b.tinted(kind === 0 || kind === 5 ? 0.62 : 1, () => this.t.stain('sheet_stains', kind, w, w, Math.min(y, this.height - w / 2))));
    }
    if (a > 0.5) for (let i = 0; i < 1 + this.space.area / 7; i++) { const x = this.r.range(this.space.x0, this.space.x1), z = this.r.range(this.space.z0, this.space.z1), w = this.r.range(0.3, 1.1); if (this.space.fits(x, z, 180, w, w, true)) this.at({ x, z, facing: this.r.range(0, 360) }, () => this.b.tinted(0.6, () => this.t.spill('sheet_stains', this.r.pick([0, 5, 6, 1]), w))); }
  }
  /** What is warm: dust rises over it and stays on the wall. */
  private readonly hot: { e: Edge; s: number; w: number; h: number }[] = [];
  /**
   * What use leaves behind, each where its cause is: dirt along the foot of the walls and scuffs on the skirting, runs under the windows, dust over what is warm, the way from door to door
   * on the floor, a paler place where a picture hung. It has its own chance, so nothing else in the room changes with it.
   */
  wear(): void {
    const a = this.age, sp = this.space, r = this.r.fork('wear'), t = this.t, b = this.b; if (a < 0.2 || !this.look.worn('edge')) return;
    const over = (e: Edge, s: number, w: number): boolean => [-0.5, 0, 0.5].some((k) => { const c = e.plane + e.sign * 0.08; return e.axis === 'x' ? sp.stairs(s + k * w * 0.9, c) : sp.stairs(c, s + k * w * 0.9); }); // where stairs come up there is no floor along the wall, and where they go up they hide it
    const clear = (e: Edge, s: number, w: number, low = 0): boolean => !e.doors.some(([p, q]) => s + w / 2 > p - 0.04 && s - w / 2 < q + 0.04) && !e.windows.some((q) => q.sill < low && s + w / 2 > q.a && s - w / 2 < q.b);
    b.tinted(1.75 - 0.75 * a, () => {
      for (const e of sp.edges) {
        const long = e.b - e.a, n = Math.max(1, Math.round(long / 1.1)), w = long / n; for (let i = 0; i < n; i++) { const s = e.a + (i + 0.5) * w; if (!clear(e, s, w)) continue; const h = 0.1 + 0.2 * a * r.range(0.5, 1.2), turn = r.chance(0.5) ? 1 : -1; this.hang(e, s, () => { // no mop gets into the corner between wall and floor
          const all = b.noted(() => { t.mark('edge', w * turn, h, 0.11 + h / 2); b.with(lie, () => t.mark('edge', w * turn, h * 1.3, h * 0.65, 0.0035)); if (r.chance(0.25 + 0.55 * a)) t.mark('scuffs', 0.55, 0.1, 0.07, 0.0185); if (r.chance(0.1 + 0.35 * a)) t.mark('scuffs', r.range(0.4, 0.7), 0.24, r.range(0.22, 0.34)); }); if (over(e, s, w)) b.erase(all); }); }
        for (const q of e.windows) if (q.sill > 0.5 && q.b - q.a < 2.4 && r.chance(0.2 + 0.6 * a)) { const w2 = r.range(0.35, 0.6), h = Math.min(q.sill - 0.15, r.range(0.35, 0.7)); this.hang(e, r.chance(0.5) ? q.a + w2 * 0.4 : q.b - w2 * 0.4, () => t.mark('runs', w2, h, q.sill - 0.06 - h / 2)); }
        for (const [p, q] of e.doors) for (const [s, k] of [[p - 0.09, 1], [q + 0.09, 1]]) if (k && s > e.a + 0.15 && s < e.b - 0.15 && r.chance(0.15 + 0.5 * a)) this.hang(e, s, () => t.mark('hands', 0.2, 0.5, r.range(1.05, 1.3))); // whoever comes round the corner holds on to it
      }
      for (const { e, s, w, h } of this.hot) this.hang(e, s, () => t.mark('dust', w * 1.15, Math.min(0.9, this.height - h - 0.1), h + Math.min(0.9, this.height - h - 0.1) / 2 - 0.03));
      // From door to door, or from the only one to the middle: there the carpet is grey.
      const ins = sp.edges.flatMap((e) => e.doors.map(([p, q]): [number, number] => { const m = (p + q) / 2, c = e.plane + e.sign * 0.35; return e.axis === 'x' ? [m, c] : [c, m]; })), mid: [number, number] = [(sp.x0 + sp.x1) / 2, (sp.z0 + sp.z1) / 2], ways: [[number, number], [number, number]][] = ins.length > 1 ? ins.slice(1).map((q, i) => [ins[i], q]) : ins.map((q) => [q, mid]);
      for (const [[x0, z0], [x1, z1]] of ways) { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 0.62)), turn = Math.atan2(x1 - x0, z1 - z0) / RAD; for (let i = 0; i <= n; i++) { const k = i / n; if (r.chance(0.12)) continue; const x = x0 + (x1 - x0) * k + r.bell(0.06), z = z0 + (z1 - z0) * k + r.bell(0.06), all = b.noted(() => b.at(x, this.y, z, turn + r.bell(9) + (r.chance(0.5) ? 180 : 0), () => t.mark('path', r.range(0.6, 0.8), r.range(1, 1.25), 0.0045 + i * 0.0001, 0, true))); if (sp.stairs(x, z, 0.36)) b.erase(all); } }
      if (a > 0.45 && r.chance(0.7)) for (let i = 0; i < 6; i++) { const e = r.pick(sp.edges.filter((q) => q.b - q.a > 1.2)); if (!e) break; const w = r.range(0.28, 0.5), h = w * r.pick([0.78, 1.28]), y = r.range(1.45, 1.65), s = r.range(e.a + w, e.b - w); if (!clear(e, s, w + 0.1, 2.2) || this.tall.some((q) => q.edge === e && Math.abs(q.s - s) < (q.w + w) / 2 && q.h > y - h / 2)) continue; this.hang(e, s, () => b.tinted(0.8, () => t.mark('ghost', w, h, y))); break; }
    });
  }
  /** The same place, moved so far that nothing of the thing stands in a wall. */
  /** How large a thing of the library is, one that opens too, and where its middle lies beside the point it is put down by. Null: there is no such thing here. */
  foot(id: string): { w: number; h: number; d: number; x: number; z: number } | null {
    const { source } = this.look.assets, item = source.items[id] as { data?: { size?: number[]; as?: string } } | undefined, as = item?.data?.as; if (as && as !== id) return this.foot(as);
    if (this.has(id)) { const b = new Box3().setFromObject(this.look.prefab(id).scene); return { w: b.max.x - b.min.x, h: b.max.y - b.min.y, d: b.max.z - b.min.z, x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }; }
    const s = item?.data?.size; return s ? { w: s[0]!, h: s[1]!, d: s[2]!, x: 0, z: 0 } : null;
  }
  within<S extends { x: number; z: number; facing: number }>(s: S, id: string, turn = 0): S { const [w, , d] = this.size(id); return { ...s, ...this.space.roomFor(s.x, s.z, s.facing + turn, w, d) }; }
  /** Loose things on the floor, where nobody has to step over them. */
  litter(list: readonly (() => void)[], size = 0.3): void { for (const fn of list) { const s = this.space.floor(size, size, 0.1, { loose: true, tries: 25 }); if (s) this.at(s, fn); } }
  socketsAndSwitch(): V3 | null {
    let at: V3 | null = null;
    for (const e of this.space.edges) for (const [a, b] of e.doors) if (!at) { const right = e.b - b > 0.3, s = right ? b + 0.2 : a - 0.2; if (s < e.a + 0.06 || s > e.b - 0.06) continue; this.hang(e, s, () => { if (this.age > 0.2) this.b.tinted(1.8 - this.age, () => this.t.mark('switch', 0.24, 0.3, 1.17, 0.002)); this.t.plateOnWall(1.2, false); }); at = e.axis === 'x' ? [s, this.y + 1.2, e.plane + 0.03 * e.sign] : [e.plane + 0.03 * e.sign, this.y + 1.2, s]; }
    for (let i = 0; i < 3; i++) { const e = this.r.pick(this.space.edges.filter((q) => q.b - q.a > 1)); if (!e) break; const s = this.r.range(e.a + 0.2, e.b - 0.2); if (!e.doors.some(([a, b]) => s > a - 0.12 && s < b + 0.12)) this.hang(e, s, () => this.t.plateOnWall(0.32, true)); }
    return at;
  }
  radiators(id = 'radiator'): void { for (const w of this.windows) { const e = this.edgeAt(w), s = w.wall.axis === 'x' ? w.x : w.z; if (e && w.y - w.height / 2 - this.y > 0.62 && this.has(id)) { const [rw, , rd] = this.size(id), off = e.plane + e.sign * (rd / 2 + 0.04), sp: Spot = { x: e.axis === 'x' ? s : off, z: e.axis === 'x' ? off : s, facing: e.axis === 'x' ? (e.sign > 0 ? 180 : 0) : e.sign > 0 ? 90 : 270, w: rw, d: rd + 0.06, h: 0.62, edge: e, s }; if (this.space.claim(sp)) { this.add(id, sp.x, sp.z, sp.facing); this.tall.push(sp); this.hot.push({ e, s, w: rw, h: 0.62 }); } } } }
  get dark(): Wood { return this.r.pick(['walnut', 'dark', 'cherry', 'oak']); }
}
import { Matrix4 } from 'three/webgpu';
/** Turned a little in the plane of the wall, about a point y up. */
const spin = (y: number, a: number) => new Matrix4().makeTranslation(0, y, 0).multiply(new Matrix4().makeRotationZ(a)).multiply(new Matrix4().makeTranslation(0, -y, 0));
/** Lays what is drawn on a wall onto the floor before it. */
const lie = new Matrix4().makeRotationY(Math.PI).multiply(new Matrix4().makeRotationX(-Math.PI / 2));
