import type { Game, Route } from 'gecam/contract.ts';
import * as THREE from 'three/webgpu';

const RAD = Math.PI / 180;
/** A road through points, for testing cars: smooth, sampled by distance, exact enough to race on. */
export class TestRoute implements Route {
  readonly length: number; readonly closed: boolean; readonly lanes: number; readonly laneWidth: number;
  private p: THREE.Vector3[] = []; private ds: number;
  constructor(points: [number, number, number][], o: { closed: boolean; lanes: number; laneWidth: number }) {
    this.closed = o.closed; this.lanes = o.lanes; this.laneWidth = o.laneWidth;
    const c = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(q[0], q[1], q[2])), o.closed, 'centripetal'); c.arcLengthDivisions = 4000; this.length = c.getLength(); const n = Math.round(this.length / 2); this.ds = this.length / n;
    for (let i = 0; i <= n; i++) this.p.push(c.getPointAt(Math.min(1, i / n)));
  }
  private i(k: number): THREE.Vector3 { const n = this.p.length - 1; return this.p[this.closed ? ((k % n) + n) % n : Math.max(0, Math.min(n, k))]; }
  at(distance: number, side = 0): { point: THREE.Vector3; heading: number; bank: number; curve: number } {
    const q = distance / this.ds, i = Math.floor(q), t = q - i, a = this.i(i), b = this.i(i + 1), z = this.i(i - 2), y = this.i(i + 3), dir = y.clone().sub(z).setY(0).normalize(), point = a.clone().lerp(b, t); point.x -= dir.z * side; point.z += dir.x * side;
    const d1 = this.i(i).clone().sub(this.i(i - 4)).setY(0).normalize(), d2 = this.i(i + 4).clone().sub(this.i(i)).setY(0).normalize();
    return { point, heading: ((Math.atan2(dir.x, -dir.z) / RAD) + 360) % 360, bank: 0, curve: (d1.x * d2.z - d1.z * d2.x) / (4 * this.ds) };
  }
  nearest(p: THREE.Vector3): { distance: number; side: number } {
    let best = 1e18, k = 0; for (let i = 0; i < this.p.length; i += 4) { const d = this.p[i].distanceToSquared(p); if (d < best) { best = d; k = i; } } for (let i = k - 4; i <= k + 4; i++) { const d = this.i(i).distanceToSquared(p); if (d < best) { best = d; k = i; } }
    const q = this.at(k * this.ds), h = q.heading * RAD, dx = p.x - q.point.x, dz = p.z - q.point.z; return { distance: Math.max(0, k * this.ds + dx * Math.sin(h) - dz * Math.cos(h)), side: dx * Math.cos(h) + dz * Math.sin(h) };
  }
}

/** Oval of about 1.4 km with two long bends. */
export const oval = (lanes = 3): TestRoute => new TestRoute([[-250, 0, 90], [-250, 0, -90], [-215, 0, -170], [-130, 0, -210], [130, 0, -210], [215, 0, -170], [250, 0, -90], [250, 0, 90], [215, 0, 170], [130, 0, 210], [-130, 0, 210], [-215, 0, 170]], { closed: true, lanes, laneWidth: 4 });
/** Mountain pass: climbs 90 m through hairpins, 2.6 km. */
export const pass = (): TestRoute => new TestRoute([[0, 0, 0], [0, 4, -120], [50, 9, -200], [140, 14, -215], [185, 18, -160], [160, 22, -100], [185, 27, -40], [250, 31, -30], [300, 36, -80], [295, 42, -170], [250, 47, -250], [270, 52, -330], [345, 57, -350], [385, 61, -290], [370, 66, -210], [400, 70, -140], [470, 75, -130], [520, 80, -190], [510, 85, -280], [450, 89, -350], [470, 92, -440], [560, 94, -480]], { closed: false, lanes: 2, laneWidth: 3.2 });

/** The road itself with paint, verge and rails, and ground beside it. */
export function lay(g: Game, r: Route, o: { rails?: boolean; lamps?: number; kerbs?: boolean; ground?: number } = {}): void {
  const asphalt = g.props.material('asphalt_clean', { metres: 4 }), paint = new THREE.MeshStandardMaterial({ color: '#c9c7bb', roughness: 0.7 }), steel = new THREE.MeshStandardMaterial({ color: '#8d9092', roughness: 0.45, metalness: 0.8 }), grass = new THREE.MeshStandardMaterial({ color: '#5d5a38', roughness: 0.95 }); paint.userData.surface = { retro: 0.5 };
  const half = (r.lanes * r.laneWidth) / 2, n = Math.round(r.length / 4), strip = (a: number, b: number, lift: number, m: THREE.Material, surface: string | null, every = 1, on = 1, drop = 0) => {
    const v: number[] = [], t: number[] = [], I: number[] = []; for (let i = 0; i <= n; i++) { const d = (i / n) * r.length, p = r.at(d, a).point, q = r.at(d, b).point; v.push(p.x, p.y + lift, p.z, q.x, q.y + lift - drop, q.z); t.push(a / 4, d / 4, b / 4, d / 4); if (i < n && i % every < on) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); s.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); s.setIndex(I); s.computeVertexNormals(); g.world.add(new THREE.Mesh(s, m), surface ? { surface: surface as any } : { solid: false });
  };
  strip(-half - 0.6, half + 0.6, 0, asphalt, 'asphalt'); strip(-half - 0.1, -half + 0.05, 0.006, paint, null); strip(half - 0.05, half + 0.1, 0.006, paint, null); for (let i = 1; i < r.lanes; i++) strip(-half + i * r.laneWidth - 0.06, -half + i * r.laneWidth + 0.06, 0.006, paint, null, 4, 1.5);
  strip(-half - 0.6 - (o.ground ?? 14), -half - 0.6, -0.02, grass, 'grass'); strip(half + 0.6, half + 0.6 + (o.ground ?? 14), -0.02, grass, 'grass');
  if (o.kerbs) for (const s of [-1, 1]) strip(s > 0 ? half + 0.1 : -half - 0.6, s > 0 ? half + 0.6 : -half - 0.1, 0.05, new THREE.MeshStandardMaterial({ color: '#a33', roughness: 0.7 }), 'concrete');
  if (o.rails) for (const s of [-1, 1]) { const v: number[] = [], I: number[] = [], at = s * (half + 1.1); for (let i = 0; i <= n; i++) { const p = r.at((i / n) * r.length, at).point; v.push(p.x, p.y + 0.42, p.z, p.x, p.y + 0.8, p.z); if (i < n) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); q.setIndex(I); q.computeVertexNormals(); const m = steel.clone(); m.side = 2; g.world.add(new THREE.Mesh(q, m), { surface: 'metal' }); }
  if (o.lamps) { const every = o.lamps, k = Math.floor(r.length / every), pole = new THREE.CylinderGeometry(0.08, 0.11, 8, 8), arm = new THREE.BoxGeometry(1.8, 0.09, 0.09), head = new THREE.BoxGeometry(0.75, 0.12, 0.28), iron = new THREE.MeshStandardMaterial({ color: '#6f7274', roughness: 0.6 }), lit = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffb060', emissiveIntensity: 26000 }); lit.userData.surface = { lamp: true, noShadow: true };
    for (let i = 0; i < k; i++) { const p = r.at(i * every, half + 1.7), h = -p.heading * RAD, q = new THREE.Group(); q.position.copy(p.point); q.rotation.y = h; const a = new THREE.Mesh(pole, iron); a.position.y = 4; const b = new THREE.Mesh(arm, iron); b.position.set(-0.85, 8, 0); const c = new THREE.Mesh(head, iron); c.position.set(-1.8, 7.98, 0); const e = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.2).rotateX(Math.PI / 2), lit); e.position.set(-1.8, 7.91, 0); q.add(a, b, c, e); g.world.add(q); const l = g.light.lamp({ kind: 'panel', lm: 9000, kelvin: 2050, size: [0.6, 0.2], bare: true } as any); l.position.set(-1.8, 7.9, 0); l.rotation.x = -Math.PI / 2; q.add(l); } }
}
