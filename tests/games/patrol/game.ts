import { game, THREE } from 'gecam';
import type { Game } from 'gecam';

/**
 * On foot and at the wheel in one game: a police officer drives up to a house, gets out, fetches a tape from the living room, gets in again and drives off.
 * By itself the autopilot plays it with nothing but the player's buttons. --set begin=foot starts beside the car, --set sets=walk+drive takes another set for the legs,
 * --set sets=walk+fly puts an aeroplane in its place: a pilot who carries the mail to the door. --set place=bare leaves the house out, for tests of the doors of the car,
 * --set body=yes gives him a body of his own; film=man lets a cameraman film it, film=dash the camera behind the windscreen, in and out of the car.
 */
const ask = new URLSearchParams(globalThis.location?.search ?? ''), set = (globalThis as any).__gecamTools?.args ?? {}, query = (k: string, d?: string): any => set[k] ?? ask.get(k) ?? d;
const V = (x: number, z: number): THREE.Vector3 => new THREE.Vector3(x, 0, z);

const sets = query('sets', 'shooter,drive') as string, flies = /fly/.test(sets);
export default game({
  title: 'UNIT 12', subtitle: 'Garrett County, 1994', camera: query('camera', 'hi8'), date: '1994-06-18 19:20', weather: 'clear',
  controls: sets.split(/[,+]/) as any,
  help: flies ? ['Take the mail to the door, then fly on.', '{interact} gets in and out.'] : ['Drive to the house, get out with {interact@car} and search it.', '{fire} shoots. {throttle} drives.'].slice(0, /shooter/.test(sets) ? 2 : 1),
  build(g) {
    const bare = query('place') === 'bare'; if (flies || bare) g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(500, 300).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5b6f3a, roughness: 1 })), { surface: 'grass' });
    const home = bare ? { spots: { door: V(0, 20), street: V(0, 40), living: V(0, 10) } as Record<string, THREE.Vector3> } : g.place.house(flies ? { cars: 0, street: false, garden: false } : { cars: 0 }), door = home.spots.door, street = flies || bare ? V(door.x, 40) : home.spots.street, out = Math.sign(street.z - door.z) || 1, lane = street.z + (flies || bare ? 0 : out * 4.5);
    const car = g.vehicles.add(flies ? 'bush_plane' : 'police_us', { at: [street.x - 34, lane], facing: 90, ...(flies ? {} : { livery: { town: 'Garrett County' } }) } as any), foot = query('begin') === 'foot' || g.from === 'at the house';
    if (foot) car.place([street.x - 3, lane], 90, 0);
    const views = flies ? ['driver', 'shoulder'] : ['driver', 'bonnet', 'chase'], film = query('film') as string | undefined, body = query('body') ? { as: 'police_patrol' } : {}; g.player.boards(car, film ? {} : { views });
    if (foot) { g.player.walk({ at: [street.x - 6, lane - out * 2.6], facing: door, ...body }); g.cam.held('hand'); } else { if (query('body')) g.player.walk(body); if (flies) g.player.fly(car); else g.player.drive(car); }
    if (/shooter/.test(sets)) g.weapons.give('pistol');
    if (film === 'dash') g.cam.mount(car, 'dash'); else if (film) g.cam.film(g.player.person, { style: 'cops' });
    g.cam.stamp('camcorder'); g.ui.goal('Search the house');
    const s = { car, home, street, lane, tape: false, inside: false, stage: 'drive up' as string };
    g.player.usable(home.spots.living, { label: 'Take the tape', reach: 2, when: () => !s.tape, use: () => { s.tape = true; g.log('has the tape'); g.ui.goal('Back to the car, and away'); } });
    return s;
  },
  update(g, s) {
    const at = g.player.vehicle ? 'wheel' : 'foot'; if (at !== s.stage) { s.stage = at; g.log(`now ${at}, buttons for ${g.input.mode}`); if (at === 'foot') g.checkpoint('at the house', 'at the house'); }
    if (s.tape && g.player.vehicle && s.car.position.x - s.street.x > (flies ? 6 : 24)) g.end({ won: true, title: 'ALL CLEAR', score: Math.round(1000 - g.time * 5) });
    if (!g.player.alive || g.time > 240) g.end({ won: false, title: 'OFF DUTY' });
  },
  autopilot(g, s, pad) {
    const here = Math.abs(s.car.position.x - s.street.x) < 5;
    if (!s.tape) { if (g.player.vehicle && !here) return steer(g, s, pad, s.street.x - 1); if (!pad.board(null)) return; if (pad.walkTo(s.home.spots.living, { near: 1.6 }) && pad.lookAt(s.home.spots.living)) pad.press('interact'); return; }
    if (pad.board(s.car)) steer(g, s, pad, s.street.x + 60);
  },
});
/** Along the street to this place, and stop there. */
function steer(g: Game, s: { car: any; lane: number }, pad: any, x: number): void {
  if (flies) { // on its wheels, with the rudder; the lever stays where it is left
    const c = s.car, left = x - c.position.x, want = left > 30 ? 9 : Math.min(6, Math.max(0, left - 4)); pad.set('throttle', c.speed < want ? 0.7 : -1); pad.set('airbrake', c.speed > want + 1.5); pad.set('rudder', Math.max(-1, Math.min(1, ((((90 - c.heading + 540) % 360) - 180) + (s.lane - c.position.z) * 3) / 20))); return;
  }
  const c = s.car, left = x - c.position.x, v = c.speed, to = V(c.position.x + 14, s.lane), want = Math.atan2(to.x - c.position.x, -(to.z - c.position.z)) * 57.3, off = ((want - c.heading + 540) % 360) - 180;
  pad.set('steer', Math.max(-1, Math.min(1, off / 25))); const fast = Math.min(11, Math.sqrt(Math.max(0, left - 2) * 5)); pad.set('throttle', v < fast - 0.5 ? 0.6 : 0); pad.set(v > 2 ? 'brake' : 'handbrake', v > fast + 1 ? 0.7 : 0);
}
