import { BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, type Object3D, SphereGeometry, TorusGeometry } from 'three/webgpu';

const paint = (color: string, rough = 0.7, metal = 0, glow = 0): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(glow ? { emissive: color, emissiveIntensity: glow } : {}) });
const put = (g: Group, m: Mesh, x = 0, y = 0, z = 0): Mesh => { m.position.set(x, y, z); g.add(m); return m; };
/** A carrier bag with something in it, hanging from the fingers: the sides bulge, the plastic has folds, two loops go up to the hand. Its long side goes along with him. */
export function carrier(): BufferGeometry {
  const P: number[] = [], I: number[] = [], ROWS = 7, RING = 18; for (let j = 0; j <= ROWS; j++) for (let i = 0; i < RING; i++) {
    const v = Math.min(1, j / (ROWS - 1)), a = (i / RING) * Math.PI * 2, full = Math.sin(Math.PI * Math.min(1, v * 0.62 + 0.24)), c = Math.cos(a), s = Math.sin(a), p = 0.62, fold = (Math.sin(a * 5 + v * 4) * 0.007 + Math.sin(a * 11 - v * 9) * 0.003) * (1.2 - v * 0.7), k = j === ROWS ? 0.35 : 1;
    P.push(Math.sign(s) * Math.abs(s) ** p * (0.022 + 0.055 * full + fold) * k, -0.13 - v * 0.34 + (j > ROWS - 2 ? 0 : Math.sin(a * 3 + 1) * 0.006), Math.sign(c) * Math.abs(c) ** p * (0.125 + 0.018 * full + fold) * k + 0.01);
  }
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < RING; i++) { const n = (i + 1) % RING, a = j * RING + i, b = j * RING + n; I.push(a, a + RING, b, b, a + RING, b + RING); } for (let i = 1; i < RING - 1; i++) I.push(ROWS * RING, ROWS * RING + i + 1, ROWS * RING + i);
  for (const x of [-0.024, 0.024]) { const o = P.length / 3, way = [[-0.075, -0.14], [-0.06, -0.075], [-0.028, -0.012], [0.028, -0.012], [0.06, -0.075], [0.075, -0.14]]; way.forEach(([z, y], i) => { const k = Math.min(1, Math.max(0, -y / 0.12)), w = i === 2 || i === 3 ? 0.006 : 0.012; P.push(x * k, y, z - w + 0.01, x * k, y + (i === 2 || i === 3 ? 0.004 : 0), z + w + 0.01); }); for (let i = 0; i < way.length - 1; i++) I.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2 + 2); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
/** Things so small that nobody needs a model for them. Origin where the hand holds it, +Z the business end, +Y the thumb side. */
export const SMALL: Record<string, () => Object3D> = {
  /** Its mouth end is called `lips`, for a hand that brings it there. */
  cigarette() { const g = new Group(), rod = (long: number, r: number, m: MeshStandardMaterial, z: number): void => { put(g, new Mesh(new CylinderGeometry(r, r, long, 6), m), 0, 0, z).rotation.x = Math.PI / 2; }; g.userData.hold = 'smoke'; rod(0.024, 0.0042, paint('#c08a4e'), -0.02); rod(0.044, 0.004, paint('#e8e2d2'), 0.014); rod(0.007, 0.0042, paint('#ff5a1a', 0.9, 0, 900), 0.039); for (const [n, z] of [['lips', -0.03], ['tip', 0.042]] as const) { const e = new Group(); e.name = n; e.position.z = z; g.add(e); } return g; },
  cup() { const g = new Group(); g.userData.hold = 'cup'; put(g, new Mesh(new CylinderGeometry(0.036, 0.028, 0.095, 14), paint('#ded8ca', 0.6)), 0, 0.02, 0.035); return g; },
  can() { const g = new Group(); g.userData.hold = 'cup'; put(g, new Mesh(new CylinderGeometry(0.032, 0.032, 0.12, 14), paint('#8d2a24', 0.35, 0.6)), 0, 0.015, 0.035); return g; },
  handset() { const g = new Group(), m = paint('#23221f', 0.45); put(g, new Mesh(new BoxGeometry(0.03, 0.2, 0.03), m), 0, 0.02, 0.03); for (const y of [-0.08, 0.12]) { const c = put(g, new Mesh(new CylinderGeometry(0.028, 0.03, 0.03, 12), m), 0, y, 0.012); c.rotation.x = Math.PI / 2; } return g; },
  pad() { const g = new Group(); put(g, new Mesh(new BoxGeometry(0.15, 0.012, 0.21), paint('#e3dfd0', 0.9)), 0, 0.02, 0.08); put(g, new Mesh(new BoxGeometry(0.16, 0.006, 0.22), paint('#5a4632', 0.8)), 0, 0.012, 0.08); return g; },
  camcorder() { const g = new Group(), m = paint('#26262a', 0.5); put(g, new Mesh(new BoxGeometry(0.07, 0.09, 0.2), m), -0.02, 0.02, 0.06); const l = put(g, new Mesh(new CylinderGeometry(0.026, 0.03, 0.05, 14), m), -0.02, 0.03, 0.18); l.rotation.x = Math.PI / 2; return g; },
  gun() { const g = new Group(), m = paint('#1c1d20', 0.4, 0.7); g.userData.hold = 'pistol'; put(g, new Mesh(new BoxGeometry(0.026, 0.03, 0.18), m), 0, 0.045, 0.06); put(g, new Mesh(new BoxGeometry(0.026, 0.1, 0.034), m), 0, -0.01, 0); return g; },
  bag() { const g = new Group(), m = paint('#a59c88', 0.5); m.side = DoubleSide; put(g, new Mesh(carrier(), m)); g.userData.hold = 'carry'; return g; },
  newspaper() { const g = new Group(); const m = put(g, new Mesh(new CylinderGeometry(0.019, 0.021, 0.3, 10), paint('#bdb8a8', 0.95)), 0, 0.012, 0.045); m.rotation.x = Math.PI / 2; m.scale.x = 1.5; return g; },
  spanner() { const g = new Group(), m = paint('#8d9094', 0.35, 0.9); put(g, new Mesh(new BoxGeometry(0.018, 0.007, 0.17), m), 0, 0.012, 0.045); for (const z of [-0.045, 0.135]) put(g, new Mesh(new CylinderGeometry(0.019, 0.019, 0.009, 10), m), 0, 0.012, z); return g; },
  /** A bent wire, for a lock whose key is somewhere else. */
  lock_pick() { const g = new Group(), m = paint('#9a9da2', 0.35, 0.9); put(g, new Mesh(new BoxGeometry(0.005, 0.002, 0.13), m), 0, 0.006, 0.05); put(g, new Mesh(new BoxGeometry(0.003, 0.008, 0.002), m), 0, 0.009, 0.114); return g; },
  /** In bad light it could be anything. */
  remote() { const g = new Group(), m = paint('#141416', 0.5); put(g, new Mesh(new BoxGeometry(0.044, 0.02, 0.185), m), 0, 0.012, 0.05); for (let i = 0; i < 4; i++) put(g, new Mesh(new BoxGeometry(0.026, 0.004, 0.008), paint('#77736a')), 0, 0.023, 0.005 + i * 0.022); return g; },
  /** One ring of a pair of handcuffs round the wrist of a hand (the hand reaches along X), with the links to the other one. */
  cuff() { const g = new Group(), m = paint('#b4b7bb', 0.28, 1), ring = put(g, new Mesh(new TorusGeometry(0.035, 0.0045, 6, 18), m)); ring.rotation.y = Math.PI / 2; const l = new Group(); l.name = 'links'; for (const [z, a] of [[0.045, 0], [0.06, 1.57], [0.075, 0]]) { const k = put(l, new Mesh(new TorusGeometry(0.008, 0.002, 5, 10), m), 0, 0, -z); k.rotation.z = a; } g.add(l); return g; },
  ball() { const g = new Group(); put(g, new Mesh(new SphereGeometry(0.036, 12, 8), paint('#c8c2b0')), 0, 0, 0.03); return g; },
};
