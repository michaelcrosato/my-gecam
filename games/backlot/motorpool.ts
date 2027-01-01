import type { Game, THREE } from 'gecam';
import type { Director } from './director.ts';
import { YIELDS } from './hearing.ts';
import type { Lot } from './lot.ts';
import type { Weather } from './tank.ts';

/** A car of the lot, and where it stands when nobody has it. */
interface Pool { car: any; at: THREE.Vector3; facing: number; spot: string | null }
/**
 * Every car of the lot may be taken for a drive, Duck One first of all, as long as no scene needs it: a film studio leaves the keys in. While one is away nothing is played at its place, and what the visitor leaves standing somewhere is fetched back as soon as he is far away and
 * does not look: somebody has to do that at every studio. Until then it is his, and no scene that ends puts it back under him (`lent` in director.ts). The boat of the tank goes by the same rule, and whoever takes her wheel takes it from a Captain who is glad about it.
 * A scene that plays with a car begins when he comes near, and begins again after every pause: whoever stood at its door found it taken, always. So he may ask for it in the middle of a take as well: then it is cut, whoever sits in it gets out, and it is his. Only what he has asked to see nobody offers to break off.
 */
export function motorpool(g: Game, l: Lot, d: Director): { step(): void } {
  const all: Pool[] = (g.vehicles as unknown as { all: readonly any[] }).all.filter((c) => !c.wrecked && !/wreck/.test(c.id ?? '')).map((car) => ({ car, at: car.position.clone(), facing: car.heading, spot: Object.values(l.spots).find((s) => Object.values(s.with).includes(car))?.key ?? null }));
  const plays = (p: Pool): boolean => { const v = p.spot ? d.live.get(p.spot) : null; return !!v && v.state === 'action'; }, away = (p: Pool): boolean => p.car.position.distanceTo(p.at) > 1.5;
  for (const p of all) (g.player as any).boards(p.car, { in: p.car.id === 'golf_cart' ? 'Take the cart' : p.car.id === 'motorcycle' ? 'Take the motorcycle' : 'Take the car', out: 'Leave it here', when: () => !plays(p) });
  for (const p of all) if (p.spot) { const me = g.player as any, sits = (): boolean => !!p.car.driver || !!d.live.get(p.spot!)?.take.all.some((q) => (q as any).riding === p.car.object || (q as any).riding === p.car); me.usable(p.car.mount('driver'), { label: p.car.id === 'golf_cart' ? 'Take the cart' : p.car.id === 'motorcycle' ? 'Take the motorcycle' : 'Take the car', reach: 2.4, when: () => !me.vehicle && plays(p) && d.holds !== p.spot && Math.abs(p.car.speed) < 1.2, use() {
    const live = d.live.get(p.spot!), full = sits(); if (live) d.cut(live); g.run(function* () { const t = g.time; yield () => !sits() || g.time - t > 7; if (full) yield 1.3; /* and his legs as well */ if (!sits() && !me.vehicle && !plays(p) && me.position.distanceTo(p.car.position) < 4.5) me.enter(me.boarding.get(p.car)); });
  } }); }
  const spots = new Map(all.filter((p) => p.spot).map((p) => [p.spot!, p])); const sea = l.spots.tank_helm?.with.weather as Weather | undefined; if (sea) helm(g, d, sea); d.closed = (key) => { const p = spots.get(key); return (!!p && (away(p) || (g.player as any).vehicle === p.car)) || (!!l.spots[key]?.with.aboard && !sea?.home); };
  let due = 0; return { step(): void {
    const mine = (g.player as any).vehicle; if (mine && mine !== sea?.boat) d.lent.add(mine); if (g.time < due) return; due = g.time + 1; for (const p of all) { if (p.car !== mine && !away(p)) d.lent.delete(p.car); if (p.car === mine || p.car.driver || !away(p) || plays(p)) continue; const far = p.car.position.distanceTo(g.player.position), home = p.at.distanceTo(g.player.position); if (far > 38 && home > 30 && !g.cam.maySee(p.car.position) && !g.cam.maySee(p.at)) { p.car.place(p.at, p.facing); p.car.parked = true; d.lent.delete(p.car); } }
  } };
}
/** Her wheel: free when nobody has it, and as long as it is the Captain's he gives it away gladly: lets go, steps behind whoever wants it, and says who he really is. */
function helm(g: Game, d: Director, sea: Weather): void {
  const me = g.player as any, { boat } = sea, captain = (): any => { const who = d.live.get('tank_helm')?.take.a; return who?.alive && boat.skipper === who ? who : null; }; me.boards(boat);
  me.usable(boat.mount('driver'), { label: 'Take the wheel', reach: 2.4, when: () => !me.vehicle && !!captain(), use() {
    const live = d.live.get('tank_helm')!, who = captain(); boat.skipper = null; d.cut(live); who.stop(); who.position.copy(boat.object.localToWorld(live.take.with.aside.position.clone())); who.heading = boat.heading; who.body.startsAfresh(); me.enter(me.boarding.get(boat)); g.run(function* () { yield 0.7; if (who.alive) yield who.say(YIELDS); });
  } });
}
