import { InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardNodeMaterial, type Object3D, PlaneGeometry, Quaternion, type Texture, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Surface } from '../contract.ts';
import { forAll } from '../render/still-draws.ts';

const { attribute, normalMap, texture, uv, varying, vec2, vec3, float, screenCoordinate, fract, dot } = TSL as any;
export type MarkKind = 'bullet' | 'crack' | 'scorch' | 'blood' | 'footprint' | 'skid' | 'oil';

/** What a game asks for, and the steps of people and players: these have places of their own, or a minute of walking about would wipe out the tracks that a game has laid. */
type Kind = MarkKind | 'step';

/** Cells of the sheet (4 x 4), usual size in metres, how many may exist, roughness and lacquer-like wetness. */
const KINDS: Record<Kind, { cells: number[]; size: number; room: number; rough: number }> = {
  bullet: { cells: [0, 1, 2], size: 0.085, room: 120, rough: 0.95 }, crack: { cells: [5, 6], size: 0.42, room: 24, rough: 0.35 }, scorch: { cells: [7], size: 1.6, room: 14, rough: 1 }, blood: { cells: [8, 9], size: 0.38, room: 64, rough: 0.22 },
  footprint: { cells: [11], size: 0.3, room: 120, rough: 0.9 }, step: { cells: [11], size: 0.3, room: 240, rough: 0.9 }, skid: { cells: [12], size: 0.24, room: 420, rough: 0.8 }, oil: { cells: [13], size: 0.7, room: 24, rough: 0.12 },
};
/** What a bullet leaves in each material: cells and size. */
const HOLES: Partial<Record<Surface, [number[], number]>> = { wood: [[3], 0.075], metal: [[4], 0.042], glass: [[5], 0.3], tile: [[15], 0.1], dirt: [[14], 0.1], gravel: [[14], 0.1], grass: [[14], 0.09], leaves: [[14], 0.09], mud: [[14], 0.11], sand: [[14], 0.13], snow: [[14], 0.1], carpet: [[14], 0.03], cloth: [[14], 0.025], asphalt: [[0, 2], 0.07] };
const NO = new Set<Surface>(['water', 'flesh']);
const Z = new Vector3(0, 0, 1), q = new Quaternion(), q2 = new Quaternion(), s = new Vector3(), p = new Vector3(), m = new Matrix4(), n0 = new Vector3();

/** Flat marks a few millimetres above surfaces, one draw for all of them. They stick to things that move. */
export class Marks {
  readonly mesh: InstancedMesh;
  private data: InstancedBufferAttribute;
  private first = {} as Record<Kind, number>;
  private count = {} as Record<Kind, number>;
  private held: { on: Object3D; base: Matrix4; local: Matrix4; seen: Matrix4 }[] = [];
  private total = 0;
  private dirty = 2;
  private any = false;
  private tick = forAll(0);

  constructor(sheet: Texture, relief: Texture) {
    for (const k in KINDS) { this.first[k as Kind] = this.total; this.count[k as Kind] = 0; this.total += KINDS[k as Kind].room; }
    const g = new PlaneGeometry(1, 1);
    this.data = new InstancedBufferAttribute(new Float32Array(this.total * 4), 4);
    g.setAttribute('markCell', this.data);
    const mat = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 }) as any, cell = varying(attribute('markCell', 'vec4'), 'markCellV'), at = vec2(uv().x, float(1).sub(uv().y)).mul(0.98).add(0.01).add(cell.xy).mul(0.25), t = texture(sheet, at);
    // Soft edges out of hard pixels: a pattern that changes with every picture and averages out over a few of them.
    const grain = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(this.tick.mul(5.588238)), vec2(0.06711056, 0.00583715)))));
    mat.colorNode = vec3(t.rgb.mul(cell.w));
    mat.maskNode = t.a.greaterThan(grain.mul(0.96).add(0.03));
    mat.roughnessNode = cell.z;
    mat.normalNode = normalMap(texture(relief, at));
    this.mesh = new InstancedMesh(g, mat, this.total);
    this.mesh.name = 'fx marks'; this.mesh.frustumCulled = false; this.mesh.userData.rays = false; this.mesh.userData.solid = false;
    m.makeScale(0, 0, 0).setPosition(0, -1e4, 0);
    for (let i = 0; i < this.total; i++) this.mesh.setMatrixAt(i, m);
    this.held.length = this.total;
  }

  /** `turn` in degrees about the normal; `on` is what it sticks to. Returns false where nothing can be left. */
  add(kind: Kind, at: Vector3, normal: Vector3, rnd: () => number, o: { size?: number; turn?: number; surface?: Surface; on?: Object3D | null; tone?: number; cell?: number } = {}): boolean {
    const k = KINDS[kind];
    if (o.surface && NO.has(o.surface)) return false;
    let cells = k.cells, size = k.size;
    if (kind === 'bullet' && o.surface && HOLES[o.surface]) [cells, size] = HOLES[o.surface]!;
    const way = kind === 'skid' || kind === 'footprint' || kind === 'step', slot = this.first[kind] + (this.count[kind]++ % k.room), cell = o.cell ?? cells[Math.floor(rnd() * cells.length)], big = (o.size ?? size) * (way ? 1 : 0.85 + 0.35 * rnd()), turn = o.turn ?? (way ? 0 : cell === 3 ? (rnd() - 0.5) * 12 : rnd() * 360);
    n0.copy(normal).normalize();
    if (way && n0.y > 0.2) { // what somebody leaves on his way points there as seen from above, however steep it is
      const a = (turn * Math.PI) / 180, y = new Vector3(Math.sin(a), 0, -Math.cos(a)); y.y = -(y.x * n0.x + y.z * n0.z) / n0.y; y.normalize(); q.setFromRotationMatrix(m.makeBasis(p.crossVectors(y, n0), y, n0));
    } else { // its own top points up the wall, or north on the floor; `turn` is measured from there
      const upright = Math.abs(n0.y) > 0.8 ? s.set(0, 0, -1) : s.set(0, 1, 0), x = p.crossVectors(upright, n0).normalize(), y = new Vector3().crossVectors(n0, x); q.setFromRotationMatrix(m.makeBasis(x, y, n0)); q.multiply(q2.setFromAxisAngle(Z, (-turn * Math.PI) / 180));
    }
    const long = kind === 'skid' ? 4.2 : 1, lift = 0.0016 + 0.0007 * (slot % 5);
    p.copy(at).addScaledVector(n0, lift);
    m.compose(p, q, s.set(big, big * long, 1));
    this.mesh.setMatrixAt(slot, m);
    this.data.setXYZW(slot, cell % 4, Math.floor(cell / 4), k.rough, o.tone ?? 1);
    const on = o.on ?? null;
    if (on) { on.updateWorldMatrix(true, false); this.held[slot] = { on, base: m.clone(), local: new Matrix4().copy(on.matrixWorld).invert().multiply(m), seen: on.matrixWorld.clone() }; } else delete this.held[slot];
    this.dirty = 2; this.any = true;
    return true;
  }

  /** Before each picture. As long as there is none they are not drawn, but in the first pictures (`early`) all the same, so that their shader is there. */
  frame(index: number, early: boolean): void {
    this.mesh.visible = early || this.any; this.tick.value = index % 64;
    // Doors, cars and people carry their holes with them; what is gone takes them along.
    for (let i = 0; i < this.total; i++) {
      const h = this.held[i];
      if (!h) continue;
      const a = h.on.matrixWorld.elements, b = h.seen.elements;
      if (!attached(h.on)) { m.makeScale(0, 0, 0).setPosition(0, -1e4, 0); this.mesh.setMatrixAt(i, m); delete this.held[i]; this.dirty = 2; continue; }
      if (a[12] === b[12] && a[13] === b[13] && a[14] === b[14] && a[0] === b[0] && a[2] === b[2] && a[4] === b[4]) continue;
      h.seen.copy(h.on.matrixWorld); this.mesh.setMatrixAt(i, m.multiplyMatrices(h.on.matrixWorld, h.local)); this.dirty = 2;
    }
    if (this.dirty) { this.dirty--; this.mesh.instanceMatrix.needsUpdate = true; this.data.needsUpdate = true; }
  }
}
function attached(o: Object3D): boolean { let x: Object3D | null = o; for (; x; x = x.parent) { if (!x.visible) return false; if ((x as any).isScene) return true; } return false; }
