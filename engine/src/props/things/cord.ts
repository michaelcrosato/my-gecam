import { type BufferGeometry, Mesh, type MeshStandardMaterial, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';

const a = new Vector3(), b = new Vector3(), p = new Vector3(), n = new Vector3(), d = new Vector3(), X = new Vector3(1, 0, 0), q = new Quaternion(), flat = new Vector3();
/**
 * A cord, a hose or a rope between two places that move: many short pieces of one shape, laid end to end along the way it hangs. Only their places change, so rays and pictures have nothing new to learn.
 * `piece` runs from x = 0 to 1 and is as thick as it is.
 */
export class Cord {
  private readonly parts: Mesh[]; private readonly length: number; private readonly g: Game; private readonly stiff: number;
  /** Nothing of it lies lower than this, or than the ground where it is null. */
  floor: number | null = null;
  constructor(g: Game, piece: BufferGeometry, m: MeshStandardMaterial, o: { pieces: number; length: number; /** 0 hangs like a rope .. 1 stands out like a hose. */ stiff?: number }) {
    this.g = g; this.length = o.length; this.stiff = o.stiff ?? 0; this.parts = Array.from({ length: o.pieces }, () => { const x = new Mesh(piece, m); x.name = 'cord'; x.userData['solid'] = false; return x; });
  }
  get shown(): boolean { return !!this.parts[0]!.parent; }
  show(on: boolean): void { if (on === this.shown) return; for (const x of this.parts) if (on) this.g.scene.add(x); else x.removeFromParent(); }
  /** From here to there, both in the world; `away`, `back`: which way it leaves its two ends, if it is stiff. */
  lay(from: Vector3, to: Vector3, away?: Vector3, back?: Vector3): void {
    const { parts, length, stiff } = this, N = parts.length, far = from.distanceTo(to), slack = Math.max(0, length - far), sag = Math.sqrt(slack * Math.max(far, 0.12) * 0.37) * (1 - stiff * 0.55), k = Math.min(0.45, (0.2 + slack * 0.35)) * stiff; let low = this.floor ?? -Infinity;
    const at = (t: number, out: Vector3): Vector3 => {
      const u = 1 - t; out.lerpVectors(from, to, t); if (away && back) out.set(0, 0, 0).addScaledVector(from, u * u * u + 3 * u * u * t).addScaledVector(to, t * t * t + 3 * u * t * t).addScaledVector(away, 3 * u * u * t * k).addScaledVector(back, 3 * u * t * t * k); out.y -= sag * 4 * t * u * (1 - 0.3 * (t - u) ** 2);
      if (out.y < low) { const under = low - out.y; out.y = low; flat.set(-(to.z - from.z), 0, to.x - from.x); if (flat.lengthSq() < 1e-6) flat.set(1, 0, 0); out.addScaledVector(flat.normalize(), Math.min(under, 0.5) * Math.sin(t * Math.PI * 2) * 0.55); } return out; // what does not hang free lies there in a bend
    };
    if (this.floor === null) low = this.g.world.ground((from.x + to.x) / 2, (from.z + to.z) / 2, Math.max(from.y, to.y)).y + 0.012; at(0, a); for (let i = 0; i < N; i++) { at((i + 1) / N, b); const x = parts[i]!; d.subVectors(b, a); const l = d.length() || 1e-4; x.position.copy(a); x.quaternion.copy(q.setFromUnitVectors(X, d.multiplyScalar(1 / l))); x.scale.set(l * 1.02, 1, 1); a.copy(b); }
    void p; void n;
  }
  end(): void { this.show(false); }
}
/** Where a named place of a thing is now, in the world; false if it is not there. */
export function placeOf(o: Object3D, name: string, out: Vector3, way?: Vector3): boolean { const e = o.getObjectByName(name); if (!e) return false; e.updateWorldMatrix(true, false); out.setFromMatrixPosition(e.matrixWorld); way?.set(0, 0, 1).transformDirection(e.matrixWorld); return true; }
/** What it hangs under in the end: the scene if it is in the world. */
export function topOf(o: Object3D): Object3D { let t = o; while (t.parent) t = t.parent; return t; }
