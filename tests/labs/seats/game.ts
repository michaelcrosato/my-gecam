import { game, type Game } from 'gecam';
import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three/webgpu';
import { lay, oval } from '../cars/route.ts';

/**
 * Several players, to look at: ./gecam shot tests/labs/seats --together 'same-screen co-op 3' --set scene=wood --at 4,9
 * plain: a car park with nothing on it. wood: three of a party walk about in a forest. desk: prompts, messages, readings and a sheet for each. yard: guns. track: stock cars, from the air or (cam=side) from beside the track. house: two officers in a row house at night. road: two cars on the expressway.
 */
const ask = (n: string): string | null => (globalThis as any).__gecamTools?.args?.[n] ?? new URLSearchParams(globalThis.location?.search ?? '').get(n), scene = ask('scene') ?? 'wood', BODIES = ['man_checked_shirt', 'woman_brown_jacket', 'man_denim_jacket', 'woman_cardigan'];
const CONTROLS = { plain: 'walk', wood: 'walk', desk: 'walk', yard: 'shooter', track: 'drive', house: 'shooter', road: 'drive' } as const, NIGHT = scene === 'house' || scene === 'road';

/** What each of them is after: a new place now and then, near the others. */
function about(g: Game, s: any, pad: any, far: number): void { const n = g.player.n, w = (s.way[n] ??= { at: null, until: 0 }); if (!w.at || g.time > w.until || pad.walkTo(w.at, { near: 1.2, run: n === 1 && g.time % 20 > 12 })) { const r = s.rng, c = g.players.reduce((a: any, p: any) => a.add(p.position), g.player.position.clone().set(0, 0, 0)).multiplyScalar(1 / g.players.length); w.at = [c.x + r.range(-far, far), c.z + r.range(-far, far)]; w.until = g.time + r.range(3, 8); } }

export default game<any>({
  title: 'SEATS', camera: (ask('camera') ?? (scene === 'track' ? 'betacam' : 'vhs')) as any, controls: CONTROLS[scene as keyof typeof CONTROLS] ?? 'walk', date: NIGHT ? '1993-11-05 23:10' : '1992-09-12 16:30', where: scene === 'road' ? [35.6, 139.8] : [44, -121], weather: 'clear',
  together: `same-screen co-op 2-${ask('places') ?? 4}, same-screen versus 2-4, split-screen co-op 2-4, split-screen versus 2-4, shared-world co-op 1-4`,
  assets: [...BODIES, 'police_vest', 'police_patrol', 'fighter_afghan', 'man_hoodie', 'pistol', 'rifle', 'stock_car', 'coupe_jp', 'sedan_jp', 'taxi_jp', 'truck_jp', 'asphalt_clean'],
  build(g) {
    const s: any = { way: {}, rng: g.rng.fork('way'), foes: [] };
    if (scene === 'plain') { const lot = new Mesh(new BoxGeometry(120, 1, 120), new MeshStandardMaterial({ color: 0x77736a, roughness: 0.95 })); lot.position.y = -0.5; g.world.add(lot, { surface: 'concrete' }); g.player.walk({ at: [0, 0], facing: 0, as: BODIES }); }
    if (scene === 'wood') { g.place.forest({ size: 80, at: [0, 0], kind: 'summer', density: 0.5, seed: 'lab', clearings: [{ at: [0, 0], radius: 9 }], paths: [[[0, 0], [8, -16], [2, -34]]] }); g.player.walk({ at: [0, 0], facing: 0, as: BODIES }); const it = g.props.add('chair_plastic', { at: [1.4, -2.6], facing: 160 }); g.player.usable(it, { label: 'Sit down', use: (who) => { g.log(`${who.name} sits`); g.ui.tell('Too wet to sit on. {run} to run on'); } }); }
    if (scene === 'desk') { // prompts, messages, readings and a sheet of paper for each
      g.place.gardenCentre({ at: [0, 14], facing: 180, seed: 'pine hollow' }); g.player.walk({ at: [0, -4], facing: 0, as: BODIES }); g.ui.goal('Find something dry to sit on'); g.ui.gauge('battery', () => g.player.torch.battery, { bar: true }); g.players.forEach((p, i) => { p.torch = { on: false, battery: 1 - i * 0.3, drain: 0 }; });
      g.players.forEach((p, i) => { const it = g.props.add('chair_plastic', { at: [p.position.x, p.position.z - 1.3], facing: 180 }); p.usable(it, { label: i ? 'Search the chair' : 'Take the chair', hold: i ? 1.5 : 0, use: (who) => { if (i) g.ui.note('It rained on Sunday. It will rain on Monday.', { by: 'Marge' }); else g.ui.tell('Too wet to sit on. {run} to run on'); g.log(`${who.name} had a look`); } }); });
    }
    if (scene === 'yard') { g.place.gardenCentre({ at: [0, 14], facing: 180, seed: 'pine hollow' }); g.player.walk({ at: [0, -4], facing: 0, as: ['police_vest', 'police_patrol', 'police_vest', 'police_patrol'] }); for (const p of g.players) p.weapons.give('pistol', { rounds: 60 }); for (const [x, z] of [[-4, -9], [3, -12], [7, -8], [-8, -13]] as const) g.props.add('crate_wood', { at: [x, z], facing: x * 20 }); s.foes = [[-5, -20], [2, -24], [8, -19]].map(([x, z]) => { const f = g.people.add('man_hoodie', { at: [x!, z!], facing: 180 }); f.fight({ skill: 0.2, courage: 0.7 }); return f; }); g.ui.gauge('health', () => Math.round(g.player.health), { label: 'HEALTH' }); }
    if (scene === 'track') { const r = (s.route = oval(3)); lay(g, r, { rails: true, kerbs: true }); g.players.forEach((p, i) => { const q = r.at(40 - i * 9, i % 2 ? 2.4 : -2.4), c = g.vehicles.add('stock_car', { at: q.point, facing: q.heading }); p.drive(c); }); if (ask('cam') === 'side') g.cam.trackside(r, g.players, { every: 130 }); s.race = g.vehicles.race(r, { cars: g.players.map((p) => p.vehicle!), laps: 9, countdown: 0, grid: false }); g.ui.race(() => s.race.board?.() ?? null); }
    if (scene === 'house') { const h = (s.house = g.place.rowhouse({ at: [0, 0], facing: 180, seed: 'maple' })); g.player.walk({ at: h.spots.pavement, facing: 0, as: ['police_vest', 'police_patrol'] }); for (const p of g.players) { p.weapons.give('pistol'); p.torch = { on: true, battery: 1, drain: 0 }; } }
    if (scene === 'road') { const e = (s.road = g.place.expressway({ km: 8, seed: 'bay' })); g.players.forEach((p, i) => { const q = e.route.at(300 - i * 12, e.lane(1 + (i % 2))); p.drive(g.vehicles.add('coupe_jp', { at: q.point, facing: q.heading, kmh: 90, color: ['#b01818', '#1f4fa0', '#d9d9d2', '#1b1b1d'][i] })); }); g.vehicles.traffic(e.route, { perKm: 9, kmh: 80 }); }
    return s;
  },
  update(g, s) { if (g.time > Number(ask('seconds') ?? 120)) g.end({ scores: g.players.map((p) => p.health), lines: ['The tape ends here'] }); void s; },
  autopilot(g, s, pad) {
    if (scene === 'desk') { if (g.time > 1.5 && g.player.n === 1 && !s.took) { s.took = true; pad.press('interact'); } if (g.time > 3 && g.player.n === 2 && !s.read) pad.set('interact', true); if (g.time > 5.2) s.read = true; }
    if (scene === 'wood') about(g, s, pad, 6); else if (scene === 'yard') { const f = s.foes.filter((x: any) => x.alive).sort((a: any, b: any) => a.position.distanceTo(g.player.position) - b.position.distanceTo(g.player.position))[0]; if (!f || !pad.shoot(f)) about(g, s, pad, 5); }
    else if (scene === 'track') pad.drive(s.route, { kmh: 130 + 8 * g.player.n }); else if (scene === 'road') pad.drive(s.road.route, { kmh: 150 + 10 * g.player.n }); else if (s.house) { const list = Object.keys(s.house.spots), n = (s.at ??= {})[g.player.n] ??= g.player.n; if (pad.walkTo(s.house.spots[list[n % list.length]!]!, { near: 1.2 })) s.at[g.player.n] += 2; }
  },
});
