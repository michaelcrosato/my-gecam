import { type Bone, BufferAttribute, BufferGeometry, type SkinnedMesh } from 'three/webgpu';

const cut = new WeakMap<BufferGeometry, BufferGeometry>();
/** Joints that move with the head: the head itself, jaw, eyes and everything in the face. */
function ofHead(bones: readonly Bone[]): Set<number> { const s = new Set<number>(); bones.find((b) => b.name === 'head')?.traverse((o) => { s.add(bones.indexOf(o as Bone)); }); return s; }

/** The same skin without what hangs on the head: face, hair, helmet, cap, glasses. Shares all its numbers with the whole one; only the list of triangles is shorter. */
export function withoutHead(g: BufferGeometry, bones: readonly Bone[]): BufferGeometry {
  const had = cut.get(g); if (had) return had;
  const head = ofHead(bones), J = g.attributes.skinIndex, W = g.attributes.skinWeight, I = g.index!, on = new Float32Array(J.count), left: number[] = [];
  for (let i = 0; i < J.count; i++) for (let k = 0; k < 4; k++) if (head.has(J.getComponent(i, k))) on[i] += W.getComponent(i, k);
  for (let t = 0; t < I.count; t += 3) { const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2); if (on[a] + on[b] + on[c] < 1.2) left.push(a, b, c); }
  const r = new BufferGeometry(); for (const k in g.attributes) r.setAttribute(k, g.attributes[k]);
  r.morphAttributes = g.morphAttributes; r.morphTargetsRelative = g.morphTargetsRelative; r.boundingSphere = g.boundingSphere; r.boundingBox = g.boundingBox;
  r.setIndex(new BufferAttribute(J.count > 65535 ? new Uint32Array(left) : new Uint16Array(left), 1)); r.userData.keep = true; // like the library's own: it outlives a run
  cut.set(g, r); return r;
}

/**
 * Takes the head off a worn body for a lens that sits on its forehead, or puts it back. Shadows and mirrors look at the
 * body's stand-in for rays, which keeps its head.
 */
export function behead(person: unknown, off: boolean): void {
  const soft = (person as any)?.body?.blobs; if (soft) soft.headless = off;
  for (const m of ((person as any)?.body?.meshes ?? []) as SkinnedMesh[]) {
    const whole = (m.userData.whole ??= m.geometry) as BufferGeometry; m.geometry = off ? withoutHead(whole, m.skeleton.bones) : whole;
    m.visible = m.geometry.index!.count > 0;
  }
}
