import { BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, Vector4 } from 'three/webgpu';
import { Arm, type ArmModel } from '../action/hands.ts';
import { camOf, looksOf } from '../core/seats.ts';
import { Lamp } from '../light/lamps.ts';
import type { Car, VehicleData } from './car.ts';
import { armMaterial, dyeFor, OWN_EYES } from './cloth.ts';
import type { Vehicles } from './index.ts';
import { Limb } from './grip.ts';
import type { Shell } from './look.ts';

/** One needle: where it turns, how far, and what it reads. */
export interface Needle { at: [number, number, number]; n: [number, number, number]; up: [number, number, number]; a0: number; a1: number; v0: number; v1: number; unit: string; /** How long it is: a share of the panel's height; metres, where the dials are pictures on the model itself and there is no panel (a motorcycle). */ r: number; /** Metres from its axis where it begins, under a hub that is in the picture already. */ from?: number }
const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Night colour of the dials by country: American green-blue, Japanese orange, German amber-red. */
const NIGHT: Record<string, string> = { us: '#7fe0c0', jp: '#ff9a3c', eu: '#ffb347', race: '#ffe2b0' };

function faces(d: VehicleData & { needles?: Record<string, Needle>; dials?: string }, style: string): { day: CanvasTexture; night: CanvasTexture } | null {
  if (typeof OffscreenCanvas === 'undefined' || !d.gauges || !d.needles) return null; const W = 1024, H = Math.round((W * d.gauges.h) / d.gauges.w), q = d.gauges, at = new Vector3(...q.at), n = new Vector3(...q.n), up = new Vector3(...q.up), right = up.clone().cross(n).normalize();
  const make = (night: boolean): CanvasTexture => {
    const cv = new OffscreenCanvas(W, H), c = cv.getContext('2d')!, ink = night ? '#ffffff' : '#d9d6c8', px = W / q.w; c.fillStyle = night ? '#000' : '#0b0b0c'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = 'butt';
    if (!night) { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    for (const [k, g] of Object.entries(d.needles!)) {
      const v = new Vector3(...g.at).sub(at), x = W / 2 + v.dot(right) * px, y = H / 2 - v.dot(up) * px, big = k === 'speed' || k === 'tach', r = g.r * H * 0.97, span = g.a1 - g.a0, P = (f: number, s: number): [number, number] => { const a = g.a0 + span * f; return [x - Math.sin(a) * s, y - Math.cos(a) * s]; };
      if (!night) { c.fillStyle = '#111113'; c.beginPath(); c.arc(x, y, r * 1.04, 0, 7); c.fill(); c.strokeStyle = '#2b2b2e'; c.lineWidth = 3; c.stroke(); }
      const line = (f: number, a: number, b: number, w: number, s: string) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(...P(f, r * a)); c.lineTo(...P(f, r * b)); c.stroke(); };
      if (big) {
        const speed = k === 'speed', top = g.v1, step = speed ? (g.unit === 'mph' ? 10 : 20) : 1000, small = speed ? (g.unit === 'mph' ? 5 : 10) : 250; for (let s = g.v0; s <= top + 1e-6; s += small) { const f = (s - g.v0) / (top - g.v0), major = Math.abs(s / step - Math.round(s / step)) < 1e-6; line(f, major ? 0.8 : 0.87, 0.95, major ? 6 : 3, ink); if (major) { const t = speed ? String(Math.round(s)) : String(Math.round(s / 1000)); c.fillStyle = ink; c.font = `600 ${Math.round(r * (speed ? 0.155 : 0.2))}px Arial, sans-serif`; c.fillText(t, ...P(f, r * 0.64)); } }
        if (!speed) { const red = (d.drive.red - g.v0) / (top - g.v0); c.strokeStyle = night ? '#ff3018' : '#c4240f'; c.lineWidth = r * 0.07; c.beginPath(); for (let i = 0; i <= 24; i++) { const p = P(red + ((1 - red) * i) / 24, r * 0.915); i ? c.lineTo(...p) : c.moveTo(...p); } if (red < 1) c.stroke(); }
        c.fillStyle = ink; c.globalAlpha = 0.85; c.font = `500 ${Math.round(r * 0.115)}px Arial, sans-serif`; c.fillText(speed ? (g.unit === 'mph' ? 'MPH' : 'km/h') : 'x1000 r/min', x, y - r * 0.3); c.globalAlpha = 1;
        if (speed) { const w = r * 0.62, h = r * 0.15, yy = y + r * (style === 'us' ? 0.3 : 0.42); if (!night) { c.fillStyle = '#020202'; c.fillRect(x - w / 2, yy - h / 2, w, h); } c.font = `500 ${Math.round(h * 0.9)}px "Courier New", monospace`; c.fillStyle = night ? '#8a8a8a' : '#cfccc0'; c.fillText('084 316', x, yy + 1); }
      } else { for (const f of [0, 0.25, 0.5, 0.75, 1]) line(f, 0.68, 0.92, f % 0.5 ? 3 : 5, k === 'temp' && f === 1 ? '#d03018' : ink); c.fillStyle = ink; c.font = `600 ${Math.round(r * 0.3)}px Arial, sans-serif`; const [a, b] = k === 'fuel' ? ['E', 'F'] : ['C', 'H']; c.fillText(a, ...P(0.02, r * 0.45)); c.fillText(b, ...P(0.98, r * 0.45)); c.font = `500 ${Math.round(r * 0.24)}px Arial, sans-serif`; c.fillText({ fuel: 'FUEL', temp: 'TEMP', oilp: 'OIL', oilt: 'OIL T' }[k] ?? '', x, y + r * 0.62); }
    }
    const t = new CanvasTexture(cv as any); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; return t;
  };
  return { day: make(false), night: make(true) };
}
const cache = new Map<string, { day: CanvasTexture; night: CanvasTexture } | null>();

/** The working inside of the car the player drives: dials, needles, warning lamps, the driver's arms. */
export class Cockpit {
  readonly group = new Group();
  private s: Shell; private needles = new Map<string, { arm: Object3D; g: Needle; x: number; v: number }>();
  private dial: MeshStandardMaterial | null = null; private hand: MeshStandardMaterial; private tell = new Map<string, MeshStandardMaterial>();
  private glow: Lamp | null = null; private arms: { arm: Arm; limb: Limb; from: Vector3; pole: Vector3 }[] = []; private time = 0; private night = '#ffffff';
  private v: Vehicles; private glasses: { mesh: Mesh; at: Vector3; n: Vector3; to: Vector3; half: number; /** The one in the middle. */ inner: boolean }[] = [];
  constructor(s: Shell, v: Vehicles) {
    this.v = v;
    this.s = s; const d = s.kit.data as VehicleData & { needles?: Record<string, Needle>; dials?: string }, style = d.dials ?? d.plate ?? 'eu', q = d.gauges; this.night = NIGHT[style] ?? NIGHT.jp; this.group.name = 'cockpit'; s.group.add(this.group);
    const put = (o: Object3D, m: { at: number[]; n: number[]; up: number[] }, off = 0) => { const z = new Vector3(...(m.n as [number, number, number])), y = new Vector3(...(m.up as [number, number, number])), x = y.clone().cross(z).normalize(); o.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)); o.position.set(...(m.at as [number, number, number])).addScaledVector(z, off); this.group.add(o); };
    const quiet = (o: Object3D) => { o.traverse((c) => { c.userData.rays = false; c.userData.solid = false; c.frustumCulled = false; if ((c as Mesh).isMesh) ((c as Mesh).material as MeshStandardMaterial).userData.surface ??= { dry: true }; }); return o; };
    this.hand = new MeshStandardMaterial({ color: 0xc8481c, roughness: 0.62, emissive: new Color(1, 0.22, 0.05), emissiveIntensity: 0 });
    if (q && d.needles) {
      let f = cache.get(s.kit.id); if (f === undefined) cache.set(s.kit.id, (f = faces(d, style)));
      if (f) { const g = new PlaneGeometry(q.w, q.h), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); this.dial = new MeshStandardMaterial({ map: f.day, roughness: 0.34, emissiveMap: f.night, emissive: new Color(this.night), emissiveIntensity: 0 }); put(quiet(new Mesh(g, this.dial)), q, 0.0008); }
    }
    if (d.needles) {
      const hub = new MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.62 }); for (const [k, g] of Object.entries(d.needles)) { const pivot = new Group(), arm = new Group(), L = g.r * (q?.h ?? 1) * 0.86, low = g.from ?? -L * 0.18, w = k === 'speed' || k === 'tach' ? 0.0017 : 0.0012, b = new BufferGeometry(); b.setAttribute('position', new BufferAttribute(new Float32Array([-w, low, 0, w, low, 0, w * 0.45, L, 0, -w * 0.45, L, 0]), 3)); b.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3)); b.setIndex([0, 1, 2, 0, 2, 3]); const m = new Mesh(b, this.hand); m.position.z = 0.0035; arm.add(m); if (g.from === undefined) { const cap = new Mesh(new CylinderGeometry(L * 0.09, L * 0.1, 0.004, 14).rotateX(Math.PI / 2), hub); cap.position.z = 0.0045; arm.add(cap); } pivot.add(arm); put(quiet(pivot), g); this.needles.set(k, { arm, g, x: g.a0, v: 0 }); }
    }
    if (q && d.needles) {
      const row = [['left', '#20ff50', -0.07], ['beam', '#2050ff', 0], ['right', '#20ff50', 0.07], ['brake', '#ff2010', 0.16], ['oil', '#ff2010', -0.16]] as const; for (const [k, col, x] of row) { const m = new MeshStandardMaterial({ color: new Color(col).multiplyScalar(0.03), roughness: 0.4, emissive: new Color(col), emissiveIntensity: 0 }), a = k === 'left' || k === 'right' ? arrow(k === 'right') : new PlaneGeometry(0.0075, 0.006), o = new Group(), e = new Mesh(a, m); e.position.set(x * q.w, q.h * 0.445, 0.002); o.add(e); put(quiet(o), q); this.tell.set(k, m); }
      this.glow = new Lamp({ kind: 'panel', lm: 0.42, size: [q.w * 0.8, q.h * 0.7], color: this.night }); this.glow.on = false; this.glow.userData.reckoned = true; const gl = new Group(); this.glow.rotation.y = Math.PI; this.glow.position.z = 0.012; gl.add(this.glow); put(gl, q);
    }
    for (const k of ['mirror_in', 'mirror_l', 'mirror_r']) { const g0 = s.kit.model.parts.get(k); if (!g0) continue; const g = g0.clone(), n = new Vector3(), N = g.attributes.normal; for (let i = 0; i < N.count; i++) n.add(v1.fromBufferAttribute(N as BufferAttribute, i)); n.normalize(); g.computeBoundingBox(); const at = g.boundingBox!.getCenter(new Vector3()), side = Math.sign(at.x); g.translate(-at.x, -at.y, -at.z); g.scale(0.94, 0.94, 0.94); const m = new Mesh(g, s.kit.mirror); m.position.copy(at).addScaledVector(n, 0.008); this.group.add(quiet(m)); this.glasses.push({ mesh: m, at, n, inner: k === 'mirror_in', half: g.boundingBox!.getSize(new Vector3()).length() / 2, to: k === 'mirror_in' ? new Vector3(0, at.y - 0.26, d.outline.to + 9) /* low enough for the lamps of somebody close behind */ : new Vector3(side * (d.outline.half[4] + 2.4), 0.75, 15) }); }
  }
  private model: ArmModel | null = null;
  /** The driver's arms, in the sleeves he wears in this car. */
  private dress(c: Car): void {
    const s = this.s, model = s.arm, eye = s.kit.data.points.eye_driver; if (this.model !== model) { for (const a of this.arms) a.arm.root.removeFromParent(); this.arms.length = 0; this.model = model; if (eye && model && s.rim) for (const side of ['left', 'right'] as const) { const k = side === 'left' ? -1 : 1, arm = new Arm(model, side); arm.mesh.material = armMaterial(model.material); arm.mesh.userData.rays = false; arm.mesh.userData.eyes = new Vector4(0, 0, 0, 1e9); this.group.add(arm.root); this.arms.push({ arm, limb: new Limb(arm.bones, side), from: new Vector3(eye[0] + k * 0.19, eye[1] - 0.25, eye[2] + 0.12), pole: new Vector3(k * 0.5, -1, 0.1) }); } }
    if (this.wears !== c.sleeves) { this.wears = c.sleeves; for (const a of this.arms) a.arm.mesh.userData.dye = dyeFor(c.sleeves, model!.material.userData.cloth); }
    if (s.seat) for (const a of this.arms) { P.copy(s.seat.position).applyQuaternion(c.object.quaternion).add(c.object.position); (a.arm.mesh.userData.eyes as Vector4).set(P.x, P.y, P.z, OWN_EYES); }
  }
  private wears: Car['sleeves'] = null;
  /** Racers clip a wide mirror over the one that came with the car. It is bent: at its ends it looks out to the sides, and lanes that a flat one leaves out are in it. */
  private bend(wide: boolean): void {
    this.wide = wide; const m = this.glasses[0]; if (!m || !m.inner) return; const p = m.mesh.geometry.attributes.position as BufferAttribute, n = m.mesh.geometry.attributes.normal as BufferAttribute, across = v1.set(0, 1, 0).cross(m.n).normalize().clone();
    for (let i = 0; i < n.count; i++) { const x = along.fromBufferAttribute(p, i).dot(across) / m.half; n.setXYZ(i, ...out.copy(m.n).addScaledVector(across, wide ? x * 0.1 : 0).normalize().toArray()); } n.needsUpdate = true;
  }
  private wide = false;
  /** Mirrors are set for whoever looks: from the camera's place they show the road behind, as they do for a driver. */
  private aim(c: Car): void {
    const g = this.v.g, looks = looksOf(g), me = looks.length > 1 ? camOf(g, this.v.driven.find((d) => d.car === c)?.who) : null, eye = v1.copy((me && looks.find((l) => l.cam === (me as unknown))?.eye.position) ?? g.engine.eye.position).sub(c.object.position).applyQuaternion(q2.copy(c.object.quaternion).invert()), inside = Math.abs(eye.x) < c.plan.half && eye.y > 0.4 && eye.y < c.plan.high && eye.z > c.plan.from && eye.z < c.plan.to; if (!inside) { const p = c.data.points.eye_driver; if (p) eye.set(p[0], p[1], p[2]); }
    for (const m of this.glasses) { if (!m.inner) m.mesh.visible = !c.ajar || !c.doors.some((d) => d.amount > 0 && d.side === Math.sign(m.at.x) && (d.name === 'driver' || d.name === 'passenger')); /* on an open door hangs its own */ along.subVectors(eye, m.at).normalize(); out.subVectors(m.to, m.at).normalize(); along.add(out).normalize(); m.mesh.quaternion.setFromUnitVectors(m.n, along); m.mesh.position.copy(m.at).addScaledVector(m.n, 0.004 + m.half * Math.sqrt(Math.max(0, 1 - Math.min(1, m.n.dot(along)) ** 2))); }
  }
  hide(): void { if (this.s.mirrors) this.s.mirrors.visible = true; if (this.glow) this.glow.on = false; this.group.visible = false; for (const t of this.tell.values()) t.emissiveIntensity = 0; }

  update(c: Car, dt: number, dark: boolean, inside: boolean): void {
    this.group.visible = true; if (this.s.mirrors) this.s.mirrors.visible = false; if ((c.inner.mirror === 'wide') !== this.wide) this.bend(!this.wide); this.aim(c); this.time += dt; const b = c.body, on = c.lights !== 'off', d = c.data as VehicleData, live = c.running; const night = on && live ? (dark ? 1 : 0.35) : 0;
    if (this.dial) this.dial.emissiveIntensity = night * 2.6; this.hand.emissiveIntensity = night * 7; if (this.glow) this.glow.on = night > 0.5;
    const want: Record<string, number> = { speed: Math.abs(b.wheels[2].spin * b.wheels[2].radius) * 3.6, tach: c.rpm, fuel: live ? (c.thirsty ? c.fuel : 0.62) : 0 /* where petrol is no matter it is somewhere above the middle */, temp: live ? 0.46 + c.damage * 0.5 : 0, oilp: live ? 0.55 + 0.25 * (c.rpm / d.drive.red) : 0, oilt: live ? 0.5 : 0 };
    for (const [k, n] of this.needles) { const g = n.g, v = k === 'speed' && g.unit === 'mph' ? want.speed / 1.609 : want[k] ?? 0, a = g.a0 + (g.a1 - g.a0) * clamp((v - g.v0) / (g.v1 - g.v0), -0.02, 1.04), stiff = k === 'tach' ? 260 : k === 'speed' ? 90 : 5, damp = 2 * Math.sqrt(stiff) * 0.72; for (let i = 0; i < 3; i++) { n.v += ((a - n.x) * stiff - n.v * damp) * (dt / 3); n.x += n.v * (dt / 3); } n.arm.rotation.z = n.x + (k === 'speed' ? 0.004 : 0.0025) * Math.sin(this.time * 61 + n.x * 9) * Math.min(1, c.kmh / 60); }
    const blink = (this.time * 1.42) % 1 < 0.52, t = (k: string, x: boolean) => { const m = this.tell.get(k); if (m) m.emissiveIntensity = x ? (dark ? 60 : 900) : 0; }; t('left', live && blink && (c.indicator === 'left' || c.indicator === 'both')); t('right', live && blink && (c.indicator === 'right' || c.indicator === 'both')); t('beam', live && (c.lights === 'high' || c.flashing)); t('brake', live && (!!c.controls.handbrake || c.damage > 0.7)); t('oil', !live || c.rpm < 400);
    // ---- hands: on the rim, turning with it, one of them at the lever when the gear changes
    this.dress(c); const H = this.s.hands, seat = this.s.seat, body = this.s.sitter, show = !!H && (inside || !seat); for (const a of this.arms) a.arm.root.visible = show; if (!H || !show) return; if (!H.felt) H.feel((side, m) => { const a = this.arms[side]; return a ? a.limb.reach(a.from, m, a.pole) : 0; });
    this.arms.forEach((a, i) => { a.limb.close(H.closed[i as 0 | 1]); if (seat && body) a.limb.reach(P.copy(seat.position).add(body.arm[i].from), H.hand[i as 0 | 1], body.arm[i].pole); else a.limb.reach(a.from, H.hand[i as 0 | 1], a.pole); }); // on the shoulders of the body that is seen with them
  }
}
const P = new Vector3();
function arrow(right: boolean): BufferGeometry { const s = right ? 1 : -1, g = new BufferGeometry(), a = [0.006 * s, 0, 0, 0, 0.0045, 0, 0, -0.0045, 0, 0, 0.0018, 0, 0, -0.0018, 0, -0.006 * s, 0.0018, 0, -0.006 * s, -0.0018, 0]; g.setAttribute('position', new BufferAttribute(new Float32Array(a), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(Array(7).fill([0, 0, 1]).flat()), 3)); g.setIndex(right ? [0, 1, 2, 3, 5, 6, 3, 6, 4] : [0, 2, 1, 3, 6, 5, 3, 4, 6]); return g; }

const along = new Vector3(), v1 = new Vector3(), out = new Vector3(), q2 = new Quaternion();
