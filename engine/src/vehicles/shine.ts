import { Vector3 } from 'three/webgpu';
import type { Car } from './car.ts';
import { DOME } from './look.ts';

const at = new Vector3(), way = new Vector3(), RAD = Math.PI / 180;
/** Lux of one lamp: the same rule of thumb as for all others (`lightAt` of the people), nine times as much inside its cone as a bare bulb gives. */
const shed = (lm: number, from: Vector3, to: Vector3 | null, angle: number, p: Vector3): number => { const d2 = Math.max(0.2, from.distanceToSquared(p)), k = lm / (12.57 * d2); return !to ? k : (to.x * (p.x - from.x) + to.y * (p.y - from.y) + to.z * (p.z - from.z)) / Math.sqrt(d2) > Math.cos((angle * RAD) / 2) ? k * 9 : 0; };

/**
 * How much light cars throw on a point, lux. Reckoned from where they stand and what is switched on in this step, for by it people see somebody or miss
 * him, and a run without pictures has to take the same course as one with. The lamps in look.ts are made and moved for pictures only: they say so
 * (`userData.reckoned`), and whoever counts lamps passes over them. `without`: leaves out what shines right beside that place.
 */
export function shine(cars: readonly Car[], p: Vector3, without?: Vector3): number {
  let lux = 0;
  for (const c of cars) {
    const o = c.object, d = c.data; if (c.gone || c.wrecked || o.position.distanceToSquared(p) > 3000) continue; const live = c.powered, on = live && c.lights !== 'off', front = on || (live && c.flashing), brake = c.braking, inside = c.opens?.glow ?? 0; if (!front && !brake && !c.beacon && !inside) continue;
    const add = (x: number, y: number, z: number, lm: number, angle: number, dir: number): void => { at.set(x, y, z).applyQuaternion(o.quaternion).add(o.position); if (without && at.distanceToSquared(without) < 2.5) return; lux += shed(lm, at, dir ? way.set(0, 0, dir).applyQuaternion(o.quaternion) : null, angle, p); };
    const head = d.lamps?.head ?? []; let good = 0; if (front) for (const [i, s] of [[0, -1], [1, 1]] as const) { if (c.broken.has(i ? 'head_r' : 'head_l')) continue; good++; const h = head[i] ?? head[0]; if (h) add(head.length > 1 ? h[0] : (s * h[3]) / 2.4, h[1], h[2] - h[5] / 2, 620, 40, -1); else add(s * 0.55, 0.65, d.outline.from, 620, 40, -1); }
    if (good && (c.lights === 'high' || c.flashing)) add(0, head[0]?.[1] ?? 0.65, head[0]?.[2] ?? d.outline.from, 900, 17, -1);
    if (on || brake) add(0, (d.lamps?.tail?.[0] ?? d.lamps?.brake?.[0])?.[1] ?? 0.7, d.outline.to, brake ? 56 : 7, 150, 1);
    if (inside && d.doors?.lamp) add(...d.doors.lamp, DOME * inside * inside, 0, 0);
    // Turning lights: what comes round, taken over the whole turn.
    if (c.beacon && !c.wrecked && d.beacons) for (const s of ['l', 'r']) { const q = d.points[`beacon_${s}`]; if (q) add(q[0], q[1] + 0.12, q[2], 1500 * 1.15, 0, 0); }
  }
  return lux;
}
