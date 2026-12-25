import { type Game, type Route, THREE } from 'gecam';

/** Stands in for a car: a dashboard, two headlamps, and tail lamps for others to follow. It keeps to its line at a steady speed. */
export class BoxCar {
  readonly object = new THREE.Group();
  readonly lamps: THREE.Object3D[] = [];
  distance: number;
  side: number;
  kmh: number;
  private route: Route;
  constructor(g: Game, route: Route, o: { at?: number; side?: number; kmh?: number; lamps?: boolean; body?: boolean } = {}) {
    this.route = route; this.distance = o.at ?? 0; this.side = o.side ?? 0; this.kmh = o.kmh ?? 100;
    const mat = (color: number, roughness: number) => new THREE.MeshStandardMaterial({ color, roughness }), box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); this.object.add(b); return b; };
    if (o.body) {
      const paint = mat(0xb8bcc0, 0.25), dark = mat(0x101214, 0.2); box(1.7, 0.62, 4.3, 0, 0.62, 0, paint); box(1.45, 0.46, 1.9, 0, 1.14, 0.2, dark);
      const red = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1808, emissiveIntensity: 1500, roughness: 0.3 }); for (const x of [-0.62, 0.62]) box(0.36, 0.13, 0.04, x, 0.76, 2.17, red);
      const plate = new THREE.MeshStandardMaterial({ color: 0xe8e8e0 }); plate.userData.surface = { retro: 0.6 }; box(0.33, 0.165, 0.02, 0, 0.55, 2.17, plate);
    } else {
      const dash = mat(0x16171a, 0.32); const top = box(1.5, 0.05, 0.62, 0, 0.93, -0.86, dash); top.rotation.x = 0.1; box(1.5, 0.3, 0.08, 0, 0.78, -0.56, mat(0x121316, 0.6)); const hood = box(0.42, 0.1, 0.24, 0.36, 0.985, -0.74, dash); hood.rotation.x = 0.12; box(1.5, 0.03, 1.1, 0, 0.8, -1.9, mat(0x2a2c30, 0.2));
    }
    if (o.lamps !== false) for (const x of [-0.6, 0.6]) { const l = g.light.lamp({ kind: 'headlamp', lm: 750, kelvin: 3100 }); l.position.set(x, 0.64, -2.1); l.rotation.x = -0.012; this.object.add(l); this.lamps.push(l); }
    g.scene.add(this.object);
    this.place();
  }
  private pitch = 0;
  private high = NaN;
  /** Follows the road like a car on springs: height and pitch lag behind the surface a little. */
  private place(): void {
    const p = this.route.at(this.distance, this.side), a = this.route.at(this.distance + 1.3, this.side).point, b = this.route.at(this.distance - 1.3, this.side).point, k = 0.12;
    this.high = Number.isFinite(this.high) ? this.high + (p.point.y - this.high) * 0.35 : p.point.y;
    this.pitch += (Math.asin((a.y - b.y) / 2.6) - this.pitch) * k;
    this.object.position.set(p.point.x, this.high, p.point.z); this.object.rotation.set(this.pitch, (-p.heading * Math.PI) / 180, (-p.bank * Math.PI) / 180, 'YXZ');
  }
  step(): void { this.distance += this.kmh / 3.6 / 60; this.place(); }
}
