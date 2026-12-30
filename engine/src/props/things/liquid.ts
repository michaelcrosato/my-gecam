import { CylinderGeometry, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { Thing } from './kinds.ts';

const at = new Vector3(), way = new Vector3(), DOWN = new Vector3(0, -1, 0);
/** What runs out of a mouth: `r` thick, of a colour. The thread always falls straight down, however the bottle is held, onto whatever is under it. */
export function pours(o: { readonly r: number; readonly color: string; /** Several threads side by side, from the rose of a watering can: how many, and how far apart. */ readonly many?: number; readonly wide?: number; /** How fast it leaves the mouth, along `tip`, m/s. */ readonly throws?: number }): Pick<Thing, 'works' | 'lives'> {
  return {
    works: { pour(x, a) { x.userData['pouring'] = Math.min(1, Math.max(0, a)); } },
    lives(x, g) {
      let threads: Mesh[] | null = null; const n = o.many ?? 1; return { step() {
        const p = (x.userData['pouring'] as number | undefined) ?? 0; if (!p && !threads) return; const tip = x.getObjectByName('tip'); if (!threads) { if (!tip) return; const m = new MeshStandardMaterial({ color: o.color, roughness: 0.08 }); threads = Array.from({ length: n }, () => { const t = new Mesh(new CylinderGeometry(0.55, 1, 1, 7, 1, true).translate(0, 0.5, 0).rotateX(Math.PI), m); t.name = 'poured'; t.visible = false; t.userData['solid'] = false; g.scene.add(t); return t; }); }
        let top: Object3D = x; while (top.parent) top = top.parent; if (top !== g.scene) { for (const t of threads) { t.removeFromParent(); t.geometry.dispose(); } threads = null; x.userData['pouring'] = 0; return; }
        if (!p || !tip) { for (const t of threads) t.visible = false; return; } tip.updateWorldMatrix(true, false); at.setFromMatrixPosition(tip.matrixWorld); way.set(0, 0, 1).transformDirection(tip.matrixWorld);
        threads.forEach((t, i) => { const a = i * 2.4, q = (o.wide ?? 0) * Math.sqrt((i + 0.5) / n), v = o.throws ?? 0.25; t.position.set(at.x + Math.cos(a) * q, at.y, at.z + Math.sin(a) * q); const h = g.world.ray(t.position, DOWN, 2.5, { ignore: [x], people: false }), fall = Math.max(0.02, Math.min(h ? h.distance : 1.6, 2)), time = Math.sqrt((2 * fall) / 9.8), lean = (v * time * Math.max(0, Math.hypot(way.x, way.z))) / fall, l = Math.hypot(way.x, way.z) || 1; t.rotation.set((-way.z / l) * lean * -1, 0, (way.x / l) * lean); const thick = o.r * (0.35 + 0.65 * p) * (n > 1 ? 1 : 1 + 0.12 * Math.sin(g.time * 37)); t.scale.set(thick, fall / Math.cos(Math.min(1.2, lean)), thick); t.visible = true; });
      } };
    },
  };
}
export type { Game };
