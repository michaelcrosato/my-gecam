import { type BufferGeometry, type Camera, type Material, type Mesh, type Object3D, type Sprite, Vector4, type WebGPURenderer } from 'three/webgpu';

/**
 * three.js walks through the whole world for each of its passes: once for what is solid, once for glass, once for smoke. A film lot has six thousand things, and to come by each of them takes longer than to ask it something.
 * Somebody has done that already for this picture (`SceneSync.update`), and knows what there is to draw: here his list takes the place of the walk. What three.js asks of each thing, in which order and with what outcome, is the
 * same (tests/still-draws.test.ts).
 */
let list: readonly Object3D[] | null = null, root: Object3D | null = null; const taught = new WeakSet<object>(), at = new Vector4();
/** Draws `scene` with these things and nothing else, for as long as `draw` takes. Without a list three.js looks for itself. */
export function drawListed<T>(renderer: WebGPURenderer, scene: Object3D, things: readonly Object3D[] | null | undefined, draw: () => T): T {
  const p = (renderer as any).drawingPipeline; if (!things || !p || typeof p.pushRenderItem !== 'function' || typeof p.isCulled !== 'function' || !p._projScreenMatrix) return draw();
  if (!taught.has(p)) {
    taught.add(p); const own = p.project as (...a: unknown[]) => void;
    p.project = function (this: any, o: Object3D, camera: Camera, order: number, out: unknown, clip: unknown): void {
      if (o !== root || !list) { own.call(this, o, camera, order, out, clip); return; }
      for (const x of list as readonly Mesh[]) {
        if (!x.visible || !x.layers.test(camera.layers) || this.isCulled(x, camera)) continue; const { geometry: g, material: m } = x as { geometry: BufferGeometry; material: Material | Material[] };
        if ((x as unknown as Sprite).isSprite) at.setFromMatrixPosition(x.matrixWorld); else { if (g.boundingSphere === null) g.computeBoundingSphere(); const { center: c } = g.boundingSphere!; at.set(c.x, c.y, c.z, 1).applyMatrix4(x.matrixWorld); } at.applyMatrix4(this._projScreenMatrix);
        if (!Array.isArray(m)) { if (m.visible) this.pushRenderItem(out, x, g, m, order, at.z, null, clip); } else for (const part of g.groups) { const q = m[part.materialIndex!]; if (q?.visible) this.pushRenderItem(out, x, g, q, order, at.z, part, clip); }
      }
    };
  }
  const was = [list, root] as const; list = things; root = scene; try { return draw(); } finally { [list, root] = was; }
}
/** Things three.js draws in an order or a manner of its own, which a plain list does not know: then it has to look for itself. */
export const apart = (o: Object3D): boolean => { const x = o as any; return (x.isGroup && x.renderOrder !== 0) || x.isLOD || x.isClippingGroup || x.isBundleGroup || x.isLight || x.isArrayCamera; };
