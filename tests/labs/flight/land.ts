import { THREE, type Game } from 'gecam';
import { noise3 } from 'gecam/vehicles/flight-air.ts';

const at = (x: number, z: number) => noise3(x / 2600, 0.5, z / 2600, 7) * 0.62 + noise3(x / 1000, 2.5, z / 1000, 8) * 0.26 + noise3(x / 370, 4.5, z / 370, 9) * 0.09 + noise3(x / 120, 6.5, z / 120, 10) * 0.03;
export interface Field { x: number; z: number; heading: number; length: number }
/** A hilly country of 14 by 14 km for testing: valleys, ridges, and flat strips where they are asked for. */
export function country(g: Game, fields: Field[], o: { high?: number; snow?: number } = {}) {
  const high = o.high ?? 900, S = 14000, N = 280, snow = o.snow ?? 520, along = (f: Field, x: number, z: number) => { const h = (f.heading * Math.PI) / 180, s = Math.sin(h), c = Math.cos(h), a = (x - f.x) * s - (z - f.z) * c, b = (x - f.x) * c + (z - f.z) * s; return Math.hypot(Math.max(0, -a, a - f.length), b); };
  const y = (x: number, z: number) => { let k = 1; for (const f of fields) k = Math.min(k, Math.max(0, (along(f, x, z) - 400) / 2500)); return Math.max(0, at(x, z) + 0.2) * high * Math.min(1, k) + 2; };
  const geo = new THREE.PlaneGeometry(S, S, N, N).rotateX(-Math.PI / 2), p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(), grass = new THREE.Color('#5d6138'), moss = new THREE.Color('#474d31'), rock = new THREE.Color('#6e6a62'), white = new THREE.Color('#dfe3e8');
  for (let i = 0; i < p.count; i++) p.setY(i, y(p.getX(i), p.getZ(i))); geo.computeVertexNormals(); const n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) { const h = p.getY(i), s = n.getY(i), t = noise3(p.getX(i) / 160, 1, p.getZ(i) / 160, 3) * 0.5 + 0.5; c.copy(grass).lerp(moss, t).lerp(rock, Math.min(1, Math.max(0, (0.93 - s) * 9 + (h - 330) / 400))); if (h > snow - 160 * t && s > 0.72) c.lerp(white, Math.min(1, (h - snow + 160 * t) / 120)); c.toArray(col, i * 3); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); m.userData.ground = 'grass';
  g.world.add(new THREE.Mesh(geo, m), { surface: 'grass' });
  // Trees by the thousand, as dark cones: enough to feel speed and height.
  const cone = new THREE.ConeGeometry(2.6, 11, 6).translate(0, 5.5, 0), trees = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ color: '#232c1e', roughness: 1 }), 9000), M = new THREE.Matrix4(), q = new THREE.Quaternion(), r = g.rng.fork('trees'); let k = 0;
  for (let i = 0; i < 60000 && k < 9000; i++) { const x = r.range(-5000, 5000), z = r.range(-6500, 2500), h = y(x, z); if (h > 330 || noise3(x / 420, 3, z / 420, 21) < 0.02 || fields.some((f) => along(f, x, z) < 45)) continue; const s = r.range(0.6, 1.35); trees.setMatrixAt(k++, M.compose(new THREE.Vector3(x, h - 0.3, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.range(0, 6)), new THREE.Vector3(s, s * r.range(0.8, 1.3), s))); }
  trees.count = k; g.world.add(trees, { solid: false });
  const strips = fields.map((f) => { const h = (f.heading * Math.PI) / 180, s = Math.sin(h), co = Math.cos(h), Y = y(f.x, f.z), gravel = new THREE.Mesh(new THREE.PlaneGeometry(13, f.length + 24, 1, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8b8272', roughness: 1 })); gravel.position.set(f.x + (s * f.length) / 2, Y + 0.02, f.z - (co * f.length) / 2); gravel.rotation.y = -h; g.world.add(gravel, { surface: 'gravel' });
    const drum = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14).translate(0, 0.44, 0), paint = new THREE.MeshStandardMaterial({ color: '#b5482a', roughness: 0.7 }), drums = new THREE.InstancedMesh(drum, paint, Math.floor(f.length / 60) * 2 + 2); let d = 0; for (let a = 0; a <= f.length && d < drums.count; a += 60) for (const e of [-9, 9]) if (d < drums.count) drums.setMatrixAt(d++, M.makeTranslation(f.x + s * a + co * e, Y, f.z - co * a + s * e)); g.world.add(drums);
    return { length: f.length, closed: false, lanes: 1, laneWidth: 13, at: (a: number, side = 0) => ({ point: new THREE.Vector3(f.x + s * a + co * side, Y, f.z - co * a + s * side), heading: f.heading, bank: 0, curve: 0 }), nearest: (w: THREE.Vector3) => ({ distance: Math.max(0, Math.min(f.length, (w.x - f.x) * s - (w.z - f.z) * co)), side: (w.x - f.x) * co + (w.z - f.z) * s }) }; });
  return { y, strips };
}
