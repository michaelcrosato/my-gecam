import { game, Random, THREE, type Game, type Vehicle } from 'gecam';
import { lay, oval, pass } from './route.ts';

const ALL = ['sedan_us', 'sedan_us_old', 'wagon_us', 'police_us', 'taxi_us', 'van_us', 'pickup_us', 'truck_box', 'ambulance_us', 'fire_engine', 'bus_city', 'sedan_jp', 'coupe_jp', 'gt_jp', 'fastback_jp', 'police_jp', 'taxi_jp', 'truck_jp', 'sedan_eu', 'hatch_eu', 'compact_eu', 'touring_car', 'stock_car', 'jeep_army', 'carrier_army', 'motorcycle', 'wreck_crashed', 'wreck_burnt', 'wreck_rusty', 'wreck_jp'];
/** Which scene: gecam shot tests/labs/cars --seed 3. */
const sceneOf = (g: Game): number => { for (let i = 1; i < 40; i++) if ((new Random(i) as any).s === (g.rng as any).s) return i; return 1; };
const ground = (g: Game, id = 'asphalt_cracked') => { const q = new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 150, u.getY(i) * 150); g.world.add(new THREE.Mesh(q, g.props.material(id, { metres: 4 })), { surface: 'asphalt' }); };

/** Settings that ask for one car and its driver's hands. */
let A: Record<string, string> = {};
/** Cars from every side: parked, driven, raced, chased, crashed. Seeds choose the scene. */
export default game({
  title: 'CAR LAB', camera: 'betacam', date: '1991-06-18 16:20', controls: 'drive',
  assets: ALL,
  build(g) {
    A = g.args as Record<string, string>; const scene = sceneOf(g), s: { scene: number; car: Vehicle | null; route: any; race: any; look: number; cars: Vehicle[] } = { scene, car: null, route: null, race: null, look: 0, cars: [] };
    if (A.hands) { // the driver's hands: --set hands=sedan_us,view=shoulder,steer=0.5,shift=1,night=1 (steer: how fast the wheel goes from lock to lock)
      if (A.night) g.sky.time = '1991-06-18 23:20'; ground(g); s.car = g.vehicles.add(A.hands, { at: [0, 0], facing: 0 }); g.player.drive(s.car); (s.car as any).stay = true; if (A.night) s.car.lights = 'low'; g.cam.mount(s.car, A.view ?? 'driver');
    } else if (scene <= 6) { // rows of parked cars: 1-3 by day, 4-6 at night
      const night = scene > 3, pick = ALL.slice(((scene - 1) % 3) * 8, ((scene - 1) % 3) * 8 + 8); if (night) g.sky.time = '1991-06-18 23:20'; ground(g);
      pick.forEach((id, i) => { const c = g.vehicles.add(id, { at: [(i % 4) * 4.6 - 7, i < 4 ? 0 : 9.5], facing: 200 + (i % 3) * 6 }); if (night) c.lights = i % 2 ? 'low' : 'off'; s.cars.push(c); if (id.startsWith('police') || id === 'ambulance_us' || id === 'fire_engine') (c as any).beacon = night; });
      if (night) g.light.lamp({ kind: 'bulb', lm: 9000, kelvin: 2050, radius: 0.12, at: [-4, 7, -6] });
      g.cam.tripod([-6.4, 1.75, -8.2], [-0.6, 0.55, 1]);
    } else if (scene <= 12) { // at the wheel: 7 day oval, 8 night with lamps, 9 pass at night, 10 pass by day, 11 US police night, 12 rear seat
      const night = scene !== 7 && scene !== 10, hill = scene === 9 || scene === 10; if (night) g.sky.time = '1991-06-18 23:20'; const r = (s.route = hill ? pass() : oval()); lay(g, r, { rails: true, lamps: scene === 8 || scene === 11 || scene === 12 ? 45 : 0 });
      const id = scene === 11 ? 'police_us' : scene === 7 ? 'sedan_us' : scene === 9 ? 'fastback_jp' : scene === 12 ? 'gt_jp' : 'coupe_jp', p = r.at(hill ? 20 : 40, hill ? -1.6 : 2); s.car = g.vehicles.add(id, { at: p.point, facing: p.heading }); g.player.drive(s.car);
      g.vehicles.traffic(r, { perKm: hill ? 4 : 8, kmh: 70, ids: scene === 11 || scene === 7 ? ['sedan_us', 'pickup_us', 'van_us', 'taxi_us'] : ['sedan_jp', 'taxi_jp', 'truck_jp'] }); if (scene === 11) (s.car as any).beacon = true;
      g.cam.use(scene === 12 ? 'onboard' : 'hi8'); g.cam.mount(s.car, scene === 12 ? 'rear' : 'driver'); g.cam.zoom(0.75, { snap: true });
    } else if (scene <= 14) { // racing on the oval: 13 trackside, 14 helicopter
      const r = (s.route = oval()); lay(g, r, { rails: true, kerbs: true }); const cars = Array.from({ length: 14 }, (_, i) => g.vehicles.add(i % 2 ? 'touring_car' : 'stock_car', { at: [i * 4, 0] })); s.cars = cars; s.race = g.vehicles.race(r, { cars, laps: 4, countdown: 2 }); if (scene === 13) g.cam.trackside(r, () => s.race.standings[0].car); else g.cam.helicopter(cars[0], { height: 60, distance: 90 });
    } else if (scene === 15) { // a crash into a wall, seen from the side of the blow
      ground(g); g.world.add(new THREE.Mesh(new THREE.BoxGeometry(10, 1.2, 0.5), new THREE.MeshStandardMaterial({ color: '#8c8a84', roughness: 0.9 })), { at: [0, 0.6, -12], surface: 'concrete' }); s.car = g.vehicles.add('sedan_us', { at: [0.8, 14], facing: 0, speed: 17, color: '#5b1a20' }); s.cars = [s.car, g.vehicles.add('hatch_eu', { at: [26, -4], facing: 270, speed: 15, color: '#dcdad2' })];
      g.cam.tripod([5.4, 1.5, -10.4], [0.8, 0.6, -8.6]);
    } else if (scene === 16) { // army, motorcycle, wrecks
      ground(g, 'sand_packed'); ['jeep_army', 'motorcycle', 'wreck_crashed', 'wreck_rusty', 'carrier_army', 'wreck_burnt', 'wreck_jp'].forEach((id, i) => s.cars.push(g.vehicles.add(id, { at: [(i % 4) * 4.4 - 6.4, i < 4 ? 0 : 8.5], facing: 205 + (i % 3) * 7 }))); g.cam.tripod([-1.2, 1.75, -9.4], [0, 0.5, 3]);
    } else if (scene === 20) { // a television race: oval, pit stops, a tyre that bursts in the middle of the field
      const track = g.place.raceTrack({ layout: 'oval' }); s.cars = Array.from({ length: 12 }, (_, i) => { const c = g.vehicles.add('stock_car', { at: [0, 0], tune: { power: 1 + (i % 4) * 0.01 } }); if (i !== 6) c.driver = g.vehicles.follow(track, { skill: 0.94 - (i % 5) * 0.005 }); return c; }); s.car = s.cars[6]; s.route = track.route; g.player.drive(s.car);
      const race = (s.race = g.vehicles.race(track, { cars: s.cars, laps: 20, countdown: 3, tyres: true, fuel: true, cautions: true })); g.ui.race(() => race.board(s.car!)); g.after(70, () => race.standings[3].car.puncture('fr')); g.cam.trackside(track.route, s.car);
    } else { // 17 a motorcycle on the pass from behind, 18 from the saddle, 19 a jeep across a field
      const r = scene === 19 ? oval() : pass(); lay(g, r, { rails: scene !== 19 }); const p = r.at(20, 1.6); s.car = g.vehicles.add(scene === 19 ? 'jeep_army' : 'motorcycle', { at: p.point, facing: p.heading }); if (scene === 18) { s.route = r; g.player.drive(s.car); g.cam.mount(s.car, 'driver'); } else s.car.driver = g.vehicles.follow(r, { kmh: 95, skill: 0.85 }); if (scene === 18) g.sky.time = '1991-06-18 09:10'; else g.cam.mount(s.car, 'chase');
    }
    return s;
  },
  update(g, s) {
    if (A.shift && s.car && g.time > 1) { const c = s.car as any, k = (Math.floor((g.time - 1) / 1.2) % 5) + 1; if (c.body.gear !== k) { c.body.gear = k; c.shifts++; } }
    if (s.scene === 15 && s.cars[1]) for (const c of s.cars.slice(0, 2)) c.controls.throttle = g.time < 1 ? 0.6 : 0;
    if (s.race && g.time > 1 && Math.floor(g.time * 60) % 600 === 0) g.log('order', s.race.standings.slice(0, 4).map((x: any) => `${x.car.id} ${x.car.number ?? ''} ${x.distance.toFixed(0)}`).join(', '));
    if (g.time > 600) g.end({ won: true });
  },
  autopilot(g, s, pad) { if (A.hands) pad.set('steer', Math.sin(Math.max(0, g.time - 1) * +(A.steer ?? 0))); else if (s.route && s.car) pad.drive(s.route, { skill: 0.85, kmh: s.scene === 9 || s.scene === 10 || s.scene === 18 ? 110 : 150 }); },
});
