import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, SphereGeometry, TorusGeometry } from 'three/webgpu';

const paint = (color: string, rough = 0.7, metal = 0, glow = 0): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(glow ? { emissive: color, emissiveIntensity: glow } : {}) });
const put = (g: Group, m: Mesh, x = 0, y = 0, z = 0): Mesh => { m.position.set(x, y, z); g.add(m); return m; };
/** Things so small that nobody needs a model for them. Origin where the hand holds it, +Z the business end, +Y the thumb side. */
export const SMALL: Record<string, () => Object3D> = {
  cigarette() { const g = new Group(); const a = put(g, new Mesh(new CylinderGeometry(0.004, 0.004, 0.062, 6), paint('#e8e2d2')), -0.012, 0.03, 0.05); a.rotation.x = 1.2; const b = put(g, new Mesh(new CylinderGeometry(0.0042, 0.0042, 0.007, 6), paint('#ff5a1a', 0.9, 0, 900)), -0.012, 0.042, 0.081); b.rotation.x = 1.2; return g; },
  cup() { const g = new Group(); put(g, new Mesh(new CylinderGeometry(0.036, 0.028, 0.095, 14), paint('#ded8ca', 0.6)), 0, 0.02, 0.035); return g; },
  can() { const g = new Group(); put(g, new Mesh(new CylinderGeometry(0.032, 0.032, 0.12, 14), paint('#8d2a24', 0.35, 0.6)), 0, 0.015, 0.035); return g; },
  handset() { const g = new Group(), m = paint('#23221f', 0.45); put(g, new Mesh(new BoxGeometry(0.03, 0.2, 0.03), m), 0, 0.02, 0.03); for (const y of [-0.08, 0.12]) { const c = put(g, new Mesh(new CylinderGeometry(0.028, 0.03, 0.03, 12), m), 0, y, 0.012); c.rotation.x = Math.PI / 2; } return g; },
  pad() { const g = new Group(); put(g, new Mesh(new BoxGeometry(0.15, 0.012, 0.21), paint('#e3dfd0', 0.9)), 0, 0.02, 0.08); put(g, new Mesh(new BoxGeometry(0.16, 0.006, 0.22), paint('#5a4632', 0.8)), 0, 0.012, 0.08); return g; },
  camcorder() { const g = new Group(), m = paint('#26262a', 0.5); put(g, new Mesh(new BoxGeometry(0.07, 0.09, 0.2), m), -0.02, 0.02, 0.06); const l = put(g, new Mesh(new CylinderGeometry(0.026, 0.03, 0.05, 14), m), -0.02, 0.03, 0.18); l.rotation.x = Math.PI / 2; return g; },
  gun() { const g = new Group(), m = paint('#1c1d20', 0.4, 0.7); put(g, new Mesh(new BoxGeometry(0.026, 0.03, 0.18), m), 0, 0.045, 0.06); put(g, new Mesh(new BoxGeometry(0.026, 0.1, 0.034), m), 0, -0.01, 0); return g; },
  /** In bad light it could be anything. */
  remote() { const g = new Group(), m = paint('#141416', 0.5); put(g, new Mesh(new BoxGeometry(0.044, 0.02, 0.185), m), 0, 0.012, 0.05); for (let i = 0; i < 4; i++) put(g, new Mesh(new BoxGeometry(0.026, 0.004, 0.008), paint('#77736a')), 0, 0.023, 0.005 + i * 0.022); return g; },
  /** One ring of a pair of handcuffs round the wrist of a hand (the hand reaches along X), with the links to the other one. */
  cuff() { const g = new Group(), m = paint('#b4b7bb', 0.28, 1), ring = put(g, new Mesh(new TorusGeometry(0.035, 0.0045, 6, 18), m)); ring.rotation.y = Math.PI / 2; const l = new Group(); l.name = 'links'; for (const [z, a] of [[0.045, 0], [0.06, 1.57], [0.075, 0]]) { const k = put(l, new Mesh(new TorusGeometry(0.008, 0.002, 5, 10), m), 0, 0, -z); k.rotation.z = a; } g.add(l); return g; },
  ball() { const g = new Group(); put(g, new Mesh(new SphereGeometry(0.036, 12, 8), paint('#c8c2b0')), 0, 0, 0.03); return g; },
};
