import type { Game, THREE } from 'gecam';
import type { Director } from './director.ts';
import type { Lot } from './lot.ts';

/** A car of the lot, and where it stands when nobody has it. */
interface Pool { car: any; at: THREE.Vector3; facing: number; spot: string | null }
/**
 * Every car of the lot may be taken for a drive, Duck One first of all, as long as no scene needs it: a film studio leaves the keys in. While one is away nothing is played at its place, and what the visitor leaves standing somewhere is fetched back as soon as he is far away and
 * does not look: somebody has to do that at every studio. Until then it is his, and no scene that ends puts it back under him (`lent` in director.ts).
 */
export function motorpool(g: Game, l: Lot, d: Director): { step(): void } {
  const all: Pool[] = (g.vehicles as unknown as { all: readonly any[] }).all.filter((c) => !c.wrecked && !/wreck/.test(c.id ?? '')).map((car) => ({ car, at: car.position.clone(), facing: car.heading, spot: Object.values(l.spots).find((s) => Object.values(s.with).includes(car))?.key ?? null }));
  const plays = (p: Pool): boolean => { const v = p.spot ? d.live.get(p.spot) : null; return !!v && v.state === 'action'; }, away = (p: Pool): boolean => p.car.position.distanceTo(p.at) > 1.5;
  for (const p of all) (g.player as any).boards(p.car, { in: p.car.id === 'golf_cart' ? 'Take the cart' : p.car.id === 'motorcycle' ? 'Take the motorcycle' : 'Take the car', out: 'Leave it here', when: () => !plays(p) });
  const spots = new Map(all.filter((p) => p.spot).map((p) => [p.spot!, p])); d.closed = (key) => { const p = spots.get(key); return !!p && (away(p) || (g.player as any).vehicle === p.car); };
  let due = 0; return { step(): void {
    const mine = (g.player as any).vehicle; if (mine) d.lent.add(mine); if (g.time < due) return; due = g.time + 1; for (const p of all) { if (p.car !== mine && !away(p)) d.lent.delete(p.car); if (p.car === mine || p.car.driver || !away(p) || plays(p)) continue; const far = p.car.position.distanceTo(g.player.position), home = p.at.distanceTo(g.player.position); if (far > 38 && home > 30 && !g.cam.maySee(p.car.position) && !g.cam.maySee(p.at)) { p.car.place(p.at, p.facing); p.car.parked = true; d.lent.delete(p.car); } }
  } };
}
