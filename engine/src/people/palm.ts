import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three/webgpu';
import { HandSkin } from '../vehicles/grip.ts';
import { blobAt, hangsOn } from './blobs.ts';
import type { Prototype } from './load.ts';
import { J, JOINTS, Skeleton80 } from './rig.ts';

const palms = new WeakMap<Prototype, HandSkin>(), builds = new WeakMap<Prototype, string>(), v = new Vector3();
/** What build of hand somebody has, by name: all grown men have one, all women the other (props/fits.ts). */
export function buildOf(p: Prototype): string { let k = builds.get(p); if (k === undefined) { const sk = new Skeleton80(p.rest); sk.hips.fill(0); sk.solve(); builds.set(p, (k = new HandSkin(new BufferGeometry(), JOINTS.map((n, i) => ({ name: n.startsWith('right') ? n.slice(5) : '-', at: new Vector3().fromArray(sk.P, i * 3) }))).kind)); } return k; }
/**
 * The right hand of a body, for whoever closes it round something (vehicles/grip.ts). Bodies are modelled with their arms lowered; here the arm is held out
 * and the palm looks down. Men and women have the hands of the drivers, for whom holds.ts knows every wheel by heart.
 */
export function palmOf(p: Prototype): HandSkin {
  const old = palms.get(p); if (old) return old; const sk = new Skeleton80(p.rest), wrist = J.rightHand, last = J.rightLittleDistal, pos: number[] = [], joint: number[] = [], weight: number[] = []; sk.hips.fill(0); sk.solve();
  const at = JOINTS.map((_, i) => new Vector3().fromArray(sk.P, i * 3)), out = at.map((x, i) => new Matrix4().makeTranslation(x).multiply(p.inverses[i]));
  for (const { geometry: { attributes: g }, name } of p.parts) if (g.skinIndex && name !== 'fur') for (let i = 0; i < g.position.count; i++) {
    let own = 0; for (let k = 0; k < 4; k++) { const j = g.skinIndex.getComponent(i, k); if (j >= wrist && j <= last) own += g.skinWeight.getComponent(i, k); } if (own < 0.7) continue; let x = 0, y = 0, z = 0;
    for (let k = 0; k < 4; k++) { const j = g.skinIndex.getComponent(i, k), w = g.skinWeight.getComponent(i, k); v.fromBufferAttribute(g.position, i).applyMatrix4(out[j]); x += v.x * w; y += v.y * w; z += v.z * w; joint.push(j); weight.push(w); } pos.push(x, y, z);
  }
  // Somebody made of blobs has skin where the blobs of his hand are; they stand with the arm held out already, but on their feet: these joints hang from the hips.
  const root = p.blobs?.at; for (let i = 0; i < (p.blobs?.cloud.n[0] ?? 0); i++) { if (hangsOn(p.blobs!.cloud, i, wrist, last) < 0.7) continue; const q = blobAt(p.blobs!.cloud, i); if (q.alpha < 0.4) continue; pos.push(...q.place.map((x, k) => x - root![k] + sk.P[k])); joint.push(...q.joints); weight.push(...q.weights); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(joint), 4)); g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(weight), 4));
  const hand = new HandSkin(g, JOINTS.map((n, i) => ({ name: n.startsWith('right') ? n.slice(5) : '-', at: at[i] }))); hand.whose = p.id; palms.set(p, hand); return hand;
}
