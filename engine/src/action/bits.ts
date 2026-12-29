import { type BufferGeometry, BoxGeometry, Color, CylinderGeometry, DynamicDrawUsage, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three/webgpu';
import type { Surface } from '../contract.ts';

/** Small solid pieces. `case` is an empty cartridge, `shell` one of a shotgun. Unit size; `scale` makes them real. */
export type BitKind = 'chunk' | 'shard' | 'splinter' | 'leaf' | 'case' | 'shell';
const ROOM: Record<BitKind, number> = { chunk: 128, shard: 224, splinter: 72, leaf: 72, case: 72, shell: 20 };
/** What lies flat: the axis that ends up level (cartridges) or upright (plates). */
const LIES: Record<BitKind, 'axis' | 'plate' | null> = { chunk: null, shard: 'plate', splinter: 'axis', leaf: 'plate', case: 'axis', shell: 'axis' };

interface Pool { mesh: InstancedMesh; next: number; moving: number }
const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), q = new Quaternion(), q2 = new Quaternion(), v = new Vector3(), w = new Vector3(), m = new Matrix4();

class Bit {
  readonly p = new Vector3(); readonly v = new Vector3(); readonly w = new Vector3(); readonly q = new Quaternion(); readonly s = new Vector3(1, 1, 1);
  readonly checked = new Vector3(1e9, 0, 0);
  floor = -1e4; surface: Surface = 'concrete'; air = 0; bounce = 0.35; moving = false; landed = 0; settle = -1; age = 0; drag = 0;
}

/** Splinters, shards, cartridge cases, leaves: they fly, bounce, ring and stay where they fall. The oldest make room for new ones. */
export class Bits {
  readonly object = new Group();
  /** Told when something hits the floor for the first time. */
  onLand: ((kind: BitKind, at: Vector3, surface: Surface, speed: number) => void) | null = null;
  private pools = {} as Record<BitKind, Pool>;
  private bits = {} as Record<BitKind, Bit[]>;
  private ground: (p: Vector3) => { y: number; surface: Surface };
  private rays = 0;

  /** `ground` finds the floor below a point. */
  constructor(ground: (p: Vector3) => { y: number; surface: Surface }) {
    this.ground = ground;
    const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(o), make = (k: BitKind, g: BufferGeometry, mat: MeshStandardMaterial, tinted: boolean) => {
      const mesh = new InstancedMesh(g, mat, ROOM[k]);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.name = 'fx ' + k; mesh.frustumCulled = false; mesh.userData.rays = false; mesh.userData.solid = false;
      m.makeScale(0, 0, 0).setPosition(0, -1e4, 0);
      for (let i = 0; i < ROOM[k]; i++) { mesh.setMatrixAt(i, m); if (tinted) mesh.setColorAt(i, new Color(1, 1, 1)); }
      this.object.add(mesh); this.pools[k] = { mesh, next: 0, moving: 0 }; this.bits[k] = Array.from({ length: ROOM[k] }, () => new Bit());
    };
    make('chunk', lump(), std({ color: 0xffffff, roughness: 0.95 }), true);
    const pane = std({ color: 0xc9dcd6, roughness: 0.2, transparent: true, opacity: 0.3 }); pane.userData.glass = true; // real glass: tints, mirrors, and shows its dust against a lamp
    make('shard', plate(), pane, false);
    make('splinter', new BoxGeometry(1, 1, 1).applyMatrix4(new Matrix4().makeShear(0, 0.25, 0, 0, 0, 0)), std({ color: 0xffffff, roughness: 0.85 }), true);
    make('leaf', bent(), std({ color: 0xffffff, roughness: 0.8, side: 2 }), true);
    make('case', new CylinderGeometry(0.5, 0.5, 1, 9), std({ color: 0xc79a45, roughness: 0.28, metalness: 1 }), false);
    make('shell', hull(), std({ color: 0xffffff, roughness: 0.45, vertexColors: true }), false);
  }

  /** Throws one piece. `scale` in metres: thickness and length as the kind has them (cases: diameter, length, diameter). */
  add(k: BitKind, p: Vector3, vel: Vector3, scale: Vector3, rnd: () => number, o: { color?: Color; bounce?: number; spin?: number; floor?: number; /** That floor is only what lies below all of them: each asks for its own as soon as it is its turn. */ guess?: boolean; surface?: Surface; facing?: Quaternion; drag?: number } = {}): void {
    const pool = this.pools[k], i = pool.next++ % ROOM[k], b = this.bits[k][i], s = o.spin ?? 25;
    b.p.copy(p); b.v.copy(vel); b.s.copy(scale); b.w.set((rnd() - 0.5) * s, (rnd() - 0.5) * s, (rnd() - 0.5) * s);
    if (o.facing) b.q.copy(o.facing); else b.q.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    b.bounce = o.bounce ?? 0.35; b.drag = o.drag ?? 0.1; b.moving = true; b.landed = 0; b.settle = -1; b.age = 0; b.floor = o.floor ?? -1e4; b.surface = o.surface ?? 'concrete';
    b.checked.set(o.floor === undefined || o.guess ? 1e9 : p.x, 0, p.z);
    if (o.color) { pool.mesh.setColorAt(i, o.color); pool.mesh.instanceColor!.needsUpdate = true; }
    this.put(pool, i, b);
  }
  /** What lies below it; `from`: not from lower down than that, for it may be through it already. */
  private asks(b: Bit, from = -Infinity): void { this.rays++; const g = this.ground(v.copy(b.p).setY(Math.max(b.p.y, from))); b.floor = g.y; b.surface = g.surface; b.checked.set(b.p.x, 0, b.p.z); }
  private put(pool: Pool, i: number, b: Bit): void { pool.mesh.setMatrixAt(i, m.compose(b.p, b.q, b.s)); pool.moving = 2; }

  step(dt: number, wx = 0, wz = 0): void {
    this.rays = 0;
    for (const k in this.pools) {
      const kind = k as BitKind, pool = this.pools[kind];
      if (!pool.moving) continue;
      pool.moving--;
      const list = this.bits[kind], lies = LIES[kind];
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (!b.moving) continue;
        b.age += dt;
        const half = lies === 'axis' ? b.s.x / 2 : lies === 'plate' ? 0.003 : Math.min(b.s.x, b.s.y, b.s.z) * 0.42;
        if (b.settle >= 0) { // tips over onto its side
          b.settle += dt * 7;
          if (b.settle >= 1) b.moving = false;
          q2.setFromUnitVectors(v.copy(lies === 'plate' ? Z : Y).applyQuaternion(b.q), lies === 'plate' ? w.set(0, v.y < 0 ? -1 : 1, 0) : w.set(v.x || 0.01, 0, v.z).normalize());
          b.q.premultiply(q.identity().slerp(q2, Math.min(1, b.settle))).normalize(); b.p.y += (b.floor + half - b.p.y) * Math.min(1, b.settle);
          this.put(pool, i, b);
          continue;
        }
        if (Math.hypot(b.p.x - b.checked.x, b.p.z - b.checked.z) > 0.4 && this.rays < 10) this.asks(b);
        b.v.y -= 9.81 * dt;
        if (kind === 'leaf') { const f = Math.min(1, 3.2 * dt); b.v.x += (wx * 0.8 + Math.sin(b.age * 5 + i) * 0.7 - b.v.x) * f; b.v.z += (wz * 0.8 + Math.cos(b.age * 4.3 + i * 2) * 0.7 - b.v.z) * f; b.v.y -= b.v.y * Math.min(1, 7 * dt); } else if (b.drag) b.v.multiplyScalar(1 - Math.min(0.9, b.drag * dt));
        b.p.addScaledVector(b.v, dt);
        const a = b.w.length() * dt;
        if (a > 1e-5) b.q.premultiply(q.setFromAxisAngle(v.copy(b.w).normalize(), a)).normalize();
        if (b.p.y < b.floor + half && b.v.y < 0 && b.checked.x > 1e8) this.asks(b, b.floor); // nobody comes down on a floor that was only guessed
        if (b.p.y < b.floor + half && b.v.y < 0) {
          const hard = -b.v.y;
          if (b.landed++ === 0) this.onLand?.(kind, b.p, b.surface, hard);
          b.p.y = b.floor + half;
          const soft = b.surface === 'grass' || b.surface === 'leaves' || b.surface === 'snow' || b.surface === 'sand' || b.surface === 'mud' || b.surface === 'carpet';
          b.v.y = hard * b.bounce * (soft ? 0.3 : 1); b.v.x *= soft ? 0.4 : 0.68; b.v.z *= soft ? 0.4 : 0.68; b.w.multiplyScalar(0.6);
          if (b.v.y < 0.35 && Math.hypot(b.v.x, b.v.z) < 0.45) { if (lies) b.settle = 0; else b.moving = false; }
        }
        if (b.p.y < -300 || b.age > 14) { b.moving = false; }
        this.put(pool, i, b);
      }
    }
  }
  /** Before each picture. A kind of which there is nothing yet is not drawn; in the first pictures (`early`) it is all the same, so that its shader is there when something flies. */
  frame(early: boolean): void { for (const k in this.pools) { const p = this.pools[k as BitKind]; p.mesh.visible = p.next > 0 || (early && k !== 'shard'); if (p.moving) p.mesh.instanceMatrix.needsUpdate = true; } }
}

/** A broken lump: a ball with its corners pushed about. */
function lump(): BufferGeometry {
  const g = new IcosahedronGeometry(0.5, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.5 * Math.abs(Math.sin(x * 91 + y * 57 + z * 33)); p.setXYZ(i, x * k * 1.2, y * k * 0.8, z * k); }
  g.computeVertexNormals();
  return g;
}
/** A splinter of window glass: a crooked triangle with an edge one can see. */
function plate(): BufferGeometry {
  const c = [[-0.5, -0.32], [0.55, -0.18], [0.08, 0.62], [-0.38, 0.22]], t = 0.5, pos: number[] = [], add = (...i: number[][]) => i.forEach((x) => pos.push(...x));
  const f = c.map(([x, y]) => [x, y, t]), b = c.map(([x, y]) => [x, y, -t]);
  add(f[0], f[1], f[2], f[0], f[2], f[3], b[0], b[2], b[1], b[0], b[3], b[2]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; add(f[i], b[i], b[j], f[i], b[j], f[j]); }
  const g = new BoxGeometry(); g.index = null; g.deleteAttribute('uv'); g.deleteAttribute('normal'); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.clearGroups(); g.computeVertexNormals();
  return g;
}
function bent(): BufferGeometry { const g = new PlaneGeometry(1, 0.6, 2, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0.22 * (1 - 4 * p.getX(i) ** 2) - (Math.abs(p.getX(i)) > 0.4 ? 0 : 0.02)); g.computeVertexNormals(); return g; }
/** Red paper or plastic tube with a brass foot. */
function hull(): BufferGeometry {
  const g = new CylinderGeometry(0.5, 0.5, 1, 9, 4).toNonIndexed(), p = g.attributes.position, c = new Float32Array(p.count * 3), red = new Color(0x8e1512), brass = new Color(0xb98d3e);
  for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, k = y < -0.25 ? brass : red; for (let j = 0; j < 3; j++) k.toArray(c, (i + j) * 3); }
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  return g;
}
