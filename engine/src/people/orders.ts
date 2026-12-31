import { Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import { fail } from '../core/errors.ts';
import { MOVES } from './acts.ts';
import type { Person } from './person.ts';

interface Given { with?: any; on?: any; to?: any; seconds?: number; speed?: number }
const DONE: Done = { done: true };
/** Straight ahead of him, so far. */
const ahead = (p: Person, far: number): Vector3 => { const h = (p.heading * Math.PI) / 180; return new Vector3(p.position.x + Math.sin(h) * far, p.position.y, p.position.z - Math.cos(h) * far); };
/** Goes there and lays his hand on it for a while. Whatever else he is told meanwhile is the end of it: he goes where he is told now, and takes no hand along to what lies behind him. */
function* lays(p: Person, at: any, seconds: number, g: Game): Generator<any, void, any> {
  const orders = (): number => (p as unknown as { asks: number }).asks, way = p.goTo(at, { near: 0.6 }), n = orders(), other = (): boolean => orders() !== n; yield way; if (other()) return; yield p.face(at); if (other()) return;
  p.reach(at); const his = p.body.out.right; for (const until = g.time + seconds; g.time < until - 1e-6 && !other(); ) yield; if (p.body.out.right === his) p.reach(null);
}
/** What is reached by a call of its own, by its name in the catalogue as well: who found `follow` there and types `joe.act('follow', { with: june })` gets what he means. */
const CALLS: Record<string, (p: Person, v: Given, g: Game) => Done | void> = {
  walk: (p, v) => p.goTo(v.to ?? v.on ?? ahead(p, 5)), run: (p, v) => p.goTo(v.to ?? v.on ?? ahead(p, 12), { run: true }), jog: (p, v) => p.goTo(v.to ?? v.on ?? ahead(p, 9), { speed: 2.4 }), walk_backwards: (p, v) => p.goTo(v.to ?? ahead(p, -2.5), { facing: v.on ?? ahead(p, 9) }),
  step_sideways: (p, v) => { const h = ((p.heading + 90) * Math.PI) / 180; return p.goTo(v.to ?? new Vector3(p.position.x + Math.sin(h) * 1.6, p.position.y, p.position.z - Math.cos(h) * 1.6), { facing: v.on ?? ahead(p, 9) }); },
  stairs: (p, v) => (v.to ?? v.on ? p.goTo(v.to ?? v.on) : undefined), follow: (p, v) => (v.with ?? v.on ? p.follow(v.with ?? v.on) : undefined), flee: (p, v) => (v.with ?? v.on ? p.flee(v.with ?? v.on) : undefined), stand: (p) => { p.stop(); return DONE; }, creep: (p, v) => { p.crouch = true; return p.goTo(v.to ?? v.on ?? ahead(p, 3)); },
  look_at: (p, v) => { if (!(v.on ?? v.with)) return undefined; p.lookAt(v.on ?? v.with); return DONE; }, point_at: (p, v) => (v.on ?? v.with ? p.pointAt(v.on ?? v.with, v.seconds ? { seconds: v.seconds } : {}) : undefined), listen: (p, v) => { if (!v.with) return undefined; p.lookAt(v.with); return DONE; }, interview: (p, v) => { if (!v.with) return undefined; p.interview(v.with); return DONE; },
  load_boot: (p, v) => (v.on ? p.loads_(true, v) : undefined), unload_boot: (p, v) => (v.on ? p.loads_(false, v) : undefined),
  drive: (p, v) => (v.on ? p.ride(v.on, 'driver') : undefined), ride_along: (p, v) => (v.on ? p.ride(v.on, 'passenger') : undefined), hand_over: (p, v) => (v.with ? p.handTo(v.with, (v as { thing?: any }).thing) : undefined), startle: (p, v) => (v.with ?? v.on ? p.fear({ of: v.with ?? v.on }) : undefined),
  hit: (p) => { p.hit(8); return DONE; }, go_limp: (p) => { p.health = 0; return DONE; }, aim: (p, v) => { if (!(v.on ?? v.with)) return undefined; p.aimAt(v.on ?? v.with); return DONE; }, arrest: (p, v, g) => (v.with ? (g.people as any).arrest(v.with, { by: p }) : undefined), escort: (p, v) => (v.with && v.to ? p.escort(v.with, v.to) : undefined),
  ride_bike: (p, v) => (p.cycling ? p.goTo(v.to ?? ahead(p, 30)) : v.on ? p.ride(v.on) : undefined), ride_bike_hard: (p, v) => (p.cycling ? p.goTo(v.to ?? ahead(p, 50), { run: true }) : v.on ? p.ride(v.on) : undefined), ride_no_hands: (p, v) => p.cycling?.free(v.seconds ?? 4), wait_on_bike: (p) => { if (!p.cycling) return undefined; p.stop(); return DONE; },
  drop_it: (p) => { p.drop(p.holding() ? 'right' : 'left'); return DONE; }, lay_hand_on: (p, v, g) => { const at = v.on ?? v.to; if (!at) return undefined; return g.run(lays(p, at, v.seconds ?? 3, g)) as Done; },
  patrol: (p) => { p.doing = 'patrol'; return DONE; }, wander: (p) => { p.doing = 'wander'; return DONE; }, afraid_of: (p, v) => (v.with ?? v.on ? p.fear({ of: v.with ?? v.on }) : undefined),
  wounded: (p) => { p.wound(); return DONE; }, help_wounded: (p, v) => (v.with ? v.with.help(p) : undefined), take_cover: (p, v) => (v.with ? p.fight({ against: v.with }) : undefined),
};
/** A way to walk, or a call of its own, asked for by its name in the catalogue. */
export function ORDERS(p: Person, name: string, v: Given, g: Game): Done {
  const m = MOVES[name]!; if (m.gait) { // walks there in that way, and as he did before once he has arrived
    const was = p.walking, t = (p.gait(m.gait), p.goTo(v.to ?? v.on ?? ahead(p, 5), v.speed && v.speed !== 1 ? { speed: v.speed } : {})); g.run(function* () { yield t; if (p.walking === m.gait) p.gait(was); }); return t;
  }
  const d = CALLS[name]?.(p, v, g); if (d) return d; return fail('person.act', `"${name}" ${m.about.split(':')[0]}: that has a call of its own`, `write it so: ${m.code}`);
}
