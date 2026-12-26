import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three/webgpu';
import type { Game, Person } from '../contract.ts';
import type { Assets } from '../core/assets.ts';
import { lensesOf } from '../core/seats.ts';
import type { World } from '../world/index.ts';
import type { Car } from './car.ts';

/** Library people who look as if they belonged into a pit, best first. */
export const HANDS = ['mechanic', 'worker_dungarees', 'racing_driver', 'worker_tool_belt', 'man_denim_cap', 'man_dark_tshirt'];
type Role = 'jack' | 'front' | 'rear' | 'wheelF' | 'wheelR' | 'fuel';
interface Hand { p: Person; role: Role; way: Vector3[]; then: (() => void) | null }
const steel = (color: number, metalness = 0.2): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness: 0.62, metalness });
function jackModel(): Object3D { const o = new Group(), red = steel(0x8d1512), grey = steel(0x6c6e70, 0.6), a = new Mesh(new BoxGeometry(0.3, 0.12, 0.62), red), b = new Mesh(new CylinderGeometry(0.018, 0.018, 1.15, 6), grey), c = new Mesh(new CylinderGeometry(0.07, 0.07, 0.34, 8).rotateZ(Math.PI / 2), grey); a.position.y = 0.11; b.position.set(0, 0.52, 0.56); b.rotation.x = 0.85; c.position.set(0, 0.07, -0.24); o.add(a, b, c); o.name = 'jack'; return o; }
function canModel(): Object3D { const o = new Group(), red = steel(0xa3170f), a = new Mesh(new CylinderGeometry(0.15, 0.15, 0.5, 14), red), b = new Mesh(new CylinderGeometry(0.03, 0.09, 0.24, 10), steel(0x2a2b2d)); b.position.y = -0.36; o.add(a, b); o.name = 'fuel can'; return o; }

const aloft = new Vector3();
/** Is something of a man's height that stands there in the picture of this camera, whatever window he has who looks at it, and within so many metres of it, more of them the closer it has zoomed in? */
const shows = (cam: any, eye: Vector3 | undefined, zoom: number | undefined, p: Vector3, within: number): boolean => typeof cam?.maySee === 'function' && !!eye?.distanceTo && eye.distanceTo(p) < within * Math.max(1, zoom ?? 1) && cam.maySee(aloft.set(p.x, p.y + 0.9, p.z), { seen: false });
/** Would one see it in a second picture in a corner? That one may look at another place than he who plays, and knows no cuts of the first one. */
export function onSecond(g: Game, p: Vector3, within = 260): boolean { return lensesOf(g).some((c: any) => Array.isArray(c?.insets) && c.insets.some((i: any) => shows(i, i.eye?.position, i.view?.electronics?.zoom, p, within))); }
/** Would anybody see it, in the first picture or in a second one? Nobody may come, go or be put back there then. */
export function onPicture(g: Game, p: Vector3, within = 260): boolean { return onSecond(g, p, within) || lensesOf(g).some((c: any) => shows(c, c?.position, (c?.g ?? g).engine?.view?.electronics?.zoom, p, within)); }

/** Six people who jack a car up, change its wheels and fill its tank. They wait at the wall, run when it stands, and are back before it leaves. */
export class Crew {
  private g: Game; private team: Hand[] = []; private jack = jackModel(); private phase = 0; private side = -1;
  /** The car they are at, and how far along they are. */
  car: Car | null = null;
  private post = { at: new Vector3(), rx: 1, rz: 0, half: 1 };
  /** Who of `ids` is loaded; without anybody there is no crew. */
  static hands(g: Game, ids: readonly string[] = HANDS): string[] { const a = (g as any).assets as Assets | undefined; return typeof (g as any).people?.add === 'function' && a?.source?.items ? ids.filter((id) => a.source.items[id]?.kind === 'person' && a.has(id)) : []; }
  constructor(g: Game, ids: readonly string[], wheel: () => Object3D | null) {
    this.g = g; const roles: Role[] = ['jack', 'front', 'rear', 'wheelF', 'wheelR', 'fuel'], helmet = ids.includes('racing_driver'), others = ids.filter((i) => i !== 'racing_driver');
    roles.forEach((role, i) => { const id = role === 'fuel' && helmet ? 'racing_driver' : (others.length ? others : ids)[i % (others.length || ids.length)], p = g.people.add(id, { at: [0, 0], facing: 0, name: `crew ${i + 1}`, seed: `crew ${i}` } as any); const o = role[0] === 'w' ? wheel() : role === 'fuel' ? canModel() : null; (p as any).crew = true; if (o) { p.hold(o); (p as any).ready = 1; } this.team.push({ p, role, way: [], then: null }); });
    this.jack.visible = false; g.scene.add(this.jack);
  }
  get free(): boolean { return !this.car; }
  /** They stand close enough to reach a car there. */
  near(p: Vector3): boolean { return this.post.at.distanceTo(p) < 16; }
  /** Takes up its place at the wall beside a box. `side`: the wall is to the right (1) or left (-1). At once when nobody sees it, else on foot. */
  stand(point: Vector3, heading: number, side: number, half: number): void {
    const a = (heading * Math.PI) / 180, q = this.post, moved = q.at.distanceTo(point); if (moved < 1 && this.phase === 0) return; q.at.copy(point); q.rx = Math.cos(a); q.rz = Math.sin(a); q.half = half; this.side = side; const seen = (p: Vector3) => onPicture(this.g, p, 170);
    const jump = !this.team.some((h) => seen(h.p.position)) && !seen(point); this.team.forEach((h, i) => { const t = this.place(side * (half + 1.12), -2 + i * 0.8, h.p.position.y); h.way = []; h.then = () => h.p.face((heading - side * 90 + 360) % 360); if (jump) { h.p.stop(); h.p.position.copy(t); h.then(); h.then = null; } else { h.p.stop(); h.way = [t]; this.next(h); } }); this.phase = 0;
  }
  /** A point beside the box: metres to the right, metres back. */
  private place(x: number, z: number, y = this.post.at.y): Vector3 { const q = this.post, v = new Vector3(q.at.x + q.rx * x - q.rz * z, q.at.y, q.at.z + q.rz * x + q.rx * z); void y; const f = (this.g.world as unknown as World).ground?.(v.x, v.z, v.y + 1.5) as { y: number } | null | undefined; if (f && Number.isFinite(f.y)) v.y = f.y; return v; }
  /** Heading that looks at the car from one side. */
  private inward(from: number): number { return ((Math.atan2(-this.post.rx * from, this.post.rz * from) * 180) / Math.PI + 360) % 360; }
  private next(h: Hand): void { const t = h.way.shift(); if (t) h.p.goTo(t, { run: true, near: 0.35 }); else { const f = h.then; h.then = null; f?.(); } }

  /** The car stands: everybody runs. */
  begin(car: Car): void { this.car = car; this.phase = 0; const b = car.body; this.post.at.copy(car.position); const l = Math.hypot(b.rx, b.rz) || 1; this.post.rx = b.rx / l; this.post.rz = b.rz / l; this.post.half = car.plan.half; }
  /** Share of the stop that is done; called in every step while it lasts. */
  work(k: number): void { const p = k < 0.46 ? 1 : k < 0.88 ? 2 : 3; if (p !== this.phase) { this.phase = p; if (p === 3) this.back(); else this.go(p === 1 ? -this.side : this.side, p === 1); } }
  /** To one side of the car, round nose or tail when they come from the other. */
  private go(to: number, across: boolean): void {
    const c = this.car!, w = c.data.wheels, h = c.plan.half, zf = (w.fl ?? w.f)[2], zr = (w.rl ?? w.r)[2], face = this.inward(to);
    for (const q of this.team) {
      if (q.role === 'fuel') { if (across) { q.p.stop(); q.way = [this.place(this.side * (h + 0.42), zr + 0.95)]; q.then = () => { q.p.face((face + 180) % 360); q.p.act('work', { loop: true }); }; this.next(q); } continue; }
      const nose = q.role === 'jack' || q.role === 'front' || q.role === 'wheelF', end = nose ? c.plan.from - 0.65 : c.plan.to + 0.65, z = q.role === 'jack' ? -0.15 : q.role === 'front' ? zf : q.role === 'rear' ? zr : q.role === 'wheelF' ? zf - 0.72 : zr + 0.78, x = to * (h + (q.role === 'jack' ? 0.8 : q.role[0] === 'w' ? 0.78 : 0.46));
      q.p.stop(); q.way = [this.place(-to * (h + 0.6), end), this.place(to * (h + 0.6), end), this.place(x, z)]; if (q.role === 'jack') this.jack.visible = false;
      q.then = () => { q.p.face(face); q.p.act(q.role === 'jack' ? 'push' : q.role[0] === 'w' ? 'crouch' : 'fix', { loop: true }); if (q.role === 'jack') { this.jack.position.copy(this.place(to * (h + 0.2), -0.15)); this.jack.rotation.y = -Math.atan2(this.post.rz * to, this.post.rx * to) + Math.PI / 2; this.jack.visible = true; } }; this.next(q);
    }
  }
  private back(): void { const c = this.car!, face = this.inward(this.side); this.jack.visible = false; this.team.forEach((q, i) => { q.p.stop(); q.way = [this.place(this.side * (c.plan.half + 1.12), -2 + i * 0.8)]; q.then = () => { q.p.face(face); if (i === 1 || i === 4) q.p.act('clap', { seconds: 2.5 }); }; this.next(q); }); }
  /** It drives off, or has been given up. */
  end(): void { if (!this.car) return; if (this.phase !== 3) this.back(); this.car = null; this.phase = -1; }
  step(): void { for (const h of this.team) if ((h.way.length || h.then) && h.p.alive && h.p.busy !== 'walk') this.next(h); }
  remove(): void { for (const h of this.team) h.p.remove(); this.team.length = 0; this.jack.removeFromParent(); }
}
