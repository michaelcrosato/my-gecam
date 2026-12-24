import { AdditiveBlending, CanvasTexture, DoubleSide, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, PlaneGeometry, SRGBColorSpace } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Readings } from './panel.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
type C2 = OffscreenCanvasRenderingContext2D;
const { abs, cameraPosition, color, float, mix, modelWorldMatrixInverse, positionLocal, smoothstep, step, texture, uniform, vec4 } = TSL as any;
/** Something the radar sees: bearing off the nose in degrees, distance in metres, whether it is the one that matters. */
export interface Echo { bearing: number; distance: number; marked: boolean }

/** Round green tube of the radar: a beam wipes across, echoes glow and fade. */
export class Scope {
  readonly mesh: Mesh;
  private c: C2;
  private t: CanvasTexture;
  private m: MeshStandardMaterial;
  private wait = 0;
  private sweep = 0;
  private way = 1;
  /** Metres to the edge of the picture. */
  range = 20000;
  constructor(x: number, y: number, size: number) {
    const k = new OffscreenCanvas(256, 256); this.c = k.getContext('2d')!; this.c.fillStyle = '#020502'; this.c.fillRect(0, 0, 256, 256); this.t = new CanvasTexture(k as any); this.t.colorSpace = SRGBColorSpace;
    this.m = new MeshStandardMaterial({ color: '#0a120a', roughness: 0.25, emissive: '#ffffff', emissiveMap: this.t, emissiveIntensity: 140 }); this.mesh = new Mesh(new PlaneGeometry(size, size), this.m); this.mesh.position.set(x, y, -0.012); this.mesh.userData.solid = false;
  }
  update(echoes: readonly Echo[], dt: number, noise: () => number, dark: number, lift = 0): void {
    this.m.emissiveIntensity = Math.max(150 - 125 * dark, lift * 1.6); this.sweep += this.way * dt * 60; if (Math.abs(this.sweep) > 60) { this.way = -Math.sign(this.sweep); this.sweep = 60 * Math.sign(this.sweep); } if ((this.wait -= dt) > 0) return; this.wait = 1 / 15;
    const c = this.c; c.fillStyle = 'rgba(2,6,2,0.085)'; c.fillRect(0, 0, 256, 256); c.save(); c.translate(128, 236); c.strokeStyle = 'rgba(60,170,70,0.22)'; c.lineWidth = 1.5; for (const r of [70, 140, 210]) { c.beginPath(); c.arc(0, 0, r, -150 * RAD, -30 * RAD); c.stroke(); } for (const a of [-60, -30, 0, 30, 60]) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(a * RAD) * 210, -Math.cos(a * RAD) * 210); c.stroke(); }
    c.strokeStyle = 'rgba(140,255,150,0.75)'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(this.sweep * RAD) * 212, -Math.cos(this.sweep * RAD) * 212); c.stroke(); c.fillStyle = 'rgba(110,230,120,0.35)'; for (let i = 0; i < 7; i++) { const r = 210 * noise(), a = (this.sweep + (noise() - 0.5) * 6) * RAD; c.fillRect(Math.sin(a) * r, -Math.cos(a) * r, 2, 2); }
    for (const e of echoes) if (Math.abs(e.bearing) < 60 && e.distance < this.range && Math.abs(e.bearing - this.sweep) < 5) { const r = (e.distance / this.range) * 210, x = Math.sin(e.bearing * RAD) * r, y = -Math.cos(e.bearing * RAD) * r; c.fillStyle = '#d8ffd8'; c.beginPath(); c.ellipse(x, y, 7, 4, e.bearing * RAD, 0, 7); c.fill(); if (e.marked) { c.strokeStyle = '#eaffea'; c.lineWidth = 2; c.strokeRect(x - 11, y - 9, 22, 18); } } c.restore(); this.t.needsUpdate = true;
  }
}

/** Head-up display: green figures focused at infinity, so they stay on the world outside whatever the head does. */
export class HeadUp {
  readonly mesh: Mesh;
  private c: C2;
  private t: CanvasTexture;
  private bright = uniform(3000);
  private wait = 0;
  private flash = 0;
  on = true;
  /** `glass`: middle, width and height of the combiner. The picture is seen only through it, as with the real thing. */
  constructor(eye: readonly [number, number, number], glass: { at: readonly [number, number, number]; width: number; height: number }) {
    const k = new OffscreenCanvas(512, 512); this.c = k.getContext('2d')!; this.t = new CanvasTexture(k as any); this.t.colorSpace = SRGBColorSpace; this.t.anisotropy = 4;
    // Far away and large: 16 degrees across, seen from the pilot's eye.
    const far = 60, size = 2 * far * Math.tan(7.5 * RAD); const m = new MeshStandardNodeMaterial({ color: 0x000000, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }), at = [eye[0], eye[1] - far * Math.tan(2.6 * RAD), eye[2] - far], [gx, gy, gz] = glass.at.map((x, i) => x - at[i]);
    // Where the line from the lens to this point goes through the plane of the glass, and whether the glass is there.
    const lens = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz, hit = mix(lens, positionLocal, float(gz).sub(lens.z).div(positionLocal.z.sub(lens.z))), side = (x: any, half: number) => smoothstep(half * 0.94, half, abs(x)).oneMinus(), seen = side(hit.x.sub(gx), glass.width / 2).mul(side(hit.y.sub(gy), glass.height / 2)).mul(step(gz, lens.z)).mul(step(lens.z, gz + 1.6));
    const ink = texture(this.t).a.mul(seen).toVar(); m.emissiveNode = color('#48ff58').mul(ink).mul(this.bright); m.opacityNode = ink; this.mesh = new Mesh(new PlaneGeometry(size, size), m); this.mesh.position.set(at[0], at[1], at[2]); this.mesh.userData.solid = false; this.mesh.userData.rays = false;
  }
  /** `slip`: where the aircraft is really going, degrees right and down of the nose. */
  update(r: Readings, slip: [number, number], target: { x: number; y: number; distance: number } | null, bright: number, dt: number): void {
    this.mesh.visible = this.on; this.bright.value = bright; this.flash += dt; if (!this.on || (this.wait -= dt) > 0) return; this.wait = 1 / 30; const c = this.c, s = 512 / 15, G = '#ffffff';
    c.clearRect(0, 0, 512, 512); c.save(); c.translate(256, 256 - 2.6 * s); c.strokeStyle = c.fillStyle = G; c.lineWidth = 6; c.font = '700 27px "Courier New", "Liberation Mono", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.save(); c.beginPath(); c.rect(-160, -136, 320, 400); c.clip(); c.rotate(-r.bank * RAD); for (let p = -90; p <= 90; p += 5) { const y = (r.pitch - p) * -s * -1; if (Math.abs(y) > 230) continue; c.setLineDash(p < 0 ? [9, 7] : []); const w = p ? 58 : 150, g = p ? 26 : 34; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(q * g, y); c.lineTo(q * w, y); if (p) c.lineTo(q * w, y + (p > 0 ? 9 : -9)); c.stroke(); } if (p) { c.fillText(String(Math.abs(p)), -w - 24, y); c.fillText(String(Math.abs(p)), w + 24, y); } } c.setLineDash([]); c.restore();
    const vx = clamp(slip[0], -5, 5) * s, vy = clamp(slip[1], -4, 6) * s; c.beginPath(); c.arc(vx, vy, 12, 0, 7); c.moveTo(vx - 32, vy); c.lineTo(vx - 12, vy); c.moveTo(vx + 12, vy); c.lineTo(vx + 32, vy); c.moveTo(vx, vy - 12); c.lineTo(vx, vy - 24); c.stroke();
    const box = (x: number, y: number, t: string, w: number) => { c.strokeRect(x - w / 2, y - 18, w, 36); c.fillText(t, x, y + 1); }; box(-204, 0, String(Math.round(r.cas * 1.94384)), 66); box(200, 0, String(Math.round((r.altitude * 3.28084) / 10) * 10), 96);
    c.fillText(`${r.mach.toFixed(2)}`, -204, 44); c.fillText(`${r.gee.toFixed(1)}`, -204, 76); if (r.radar < 1500) c.fillText(`R${Math.round((r.radar * 3.28084) / 10) * 10}`, 200, 44);
    c.save(); c.beginPath(); c.rect(-130, -188, 260, 44); c.clip(); for (let d = -20; d <= 20; d++) { const h = Math.round(r.heading) + d, x = (h - r.heading) * 14; if (h % 5 === 0) { c.beginPath(); c.moveTo(x, -150); c.lineTo(x, h % 10 === 0 ? -160 : -155); c.stroke(); if (h % 10 === 0) c.fillText(String((((h % 360) + 360) % 360) / 10).padStart(2, '0'), x, -174); } } c.restore(); c.beginPath(); c.moveTo(0, -146); c.lineTo(-6, -137); c.lineTo(6, -137); c.closePath(); c.stroke();
    if (target) { const x = clamp(target.x, -5.6, 5.6) * s, y = clamp(target.y, -4.5, 7) * s; c.strokeRect(x - 15, y - 15, 30, 30); c.fillText((target.distance / 1852).toFixed(1), x, y + 27); } if (r.stall && this.flash % 0.5 < 0.3) { c.font = '700 26px "Courier New", "Liberation Mono", monospace'; c.fillText('PULL UP', 0, 96); } c.restore(); this.t.needsUpdate = true;
  }
}
