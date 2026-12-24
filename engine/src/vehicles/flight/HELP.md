# Aircraft: g.vehicles.add('bush_plane', ...) - cockpits, flying, pilots, strips

```ts
const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), [home, ...stops] = land.strips, start = home.route.at(20);
const plane = g.vehicles.add('bush_plane', { at: start.point, facing: start.heading });   // on its wheels, engine running, pilot in the seat
g.vehicles.add('jet_fighter', { at: [0, 900, 0], facing: 90, speed: 200 });               // in the air: a height and a speed in m/s
g.player.fly(plane);   g.cam.mount(plane, 'shoulder');                                    // controls: 'fly' in game({ ... })
```
`bush_plane` 1950s high-wing single, big tyres, mail bags | `trainer` | `crop_duster` radial sprayer, one seat | `twin_prop` 19-seat commuter |
`jet_fighter` 1980s, radar and head-up display | `helicopter`. Name the id as a plain string, so that it gets packed.
Options: `at`, `facing`, `speed`, `color`, `plate`, `parked: true` (engine off, empty), `pilot: 'woman_leather_jacket'` or `false`, `dirt` 0..1 (paint and glass),
`units: 'mph' | 'knots' | 'kmh'` on the dials, `fuel` 0..1, `load` in kg, `gear: 'skis'` (single-engined ones, for snow), `assist: 'expert'`,
`tune: { power: 1.2, drag: 0.9, weight: 1.1 }`. Aircraft take no `driver` to fly by themselves: see pilots below.

**Mounts** for `g.cam.mount(plane, name)`: `shoulder` behind the pilot: horizon, nose and dials | `driver` his own eyes, most of the view | `passenger` `cabin` `rear` |
`dash` ahead without the panel | `face` looks at the pilot | outside `strut` `wing_l` `wing_r` `nose` `tail` `roof` `belly` `gear`. From the ground:
`g.cam.tripod([30, 2, 0], plane)`. On film the crew sets the iris for the view outside; `plane.fill` 0..2 is their lamp in the cabin.

**What a game reads**
```ts
plane.altitude  .height /* above ground */  .airspeed  .speed  .verticalSpeed   // metres and m/s; a dial in mph shows airspeed * 2.24
plane.pitch  .bank  .heading       plane.fuel  .ice  .frost /* on the glass */  .inCloud    // degrees; 0..1
plane.onGround  .stalled  .damage  .wrecked       plane.flaps = 2;   plane.wheels = false;   // notches 0..3; wheels that fold away
plane.lastLanding    // { verticalSpeed, centre, distance, speed, roll }: under 1 m/s is smooth, over 3 bends something; centre and distance in metres
plane.engine.on = false;   plane.engine.fail({ seconds: 8, power: 0.3 });   plane.engine.fix();   // sputters, then 30 % power
plane.homing = stops[0].position;   plane.strips.push(...stops.map((s) => s.route));   // radio compass needle; strips it knows (for lastLanding)
```
**How it flies.** `gentle` (default): the stick banks and pitches, let go and it holds wings, heading and height; it never stalls and flares softly when
the throttle is closed below 9 m. `expert`: stick and rudder as they are, with stall, wing drop, spin, torque and slip.
Bush plane, speeds in knots (mph): lifts off at 52 (60), climbs best at 76 (87), cruises at 124 (143), approach 64 (74), stalls at 54 (62), 48 (55) with full flaps.
It takes off in 200 to 250 m and stops in 150 m at sea level; count half as much again at 2000 m. Wind, gusts, up- and downdraughts at ridges and bumps under
cloud come from `g.sky.wind`, `g.sky.weather` and the land. In cloud below freezing, ice gathers on wings (heavier, slower, stalls sooner) and glass.
Speeds of the others, approach / cruise in knots: trainer 62 / 105, crop_duster 70 / 101, twin_prop 103 / 204, jet_fighter 156 / 408, helicopter 43 / 101.

**Pilots.** An aircraft can fly itself; each call gives something to wait for:
```ts
const ace = g.vehicles.add('trainer', { at: stops[1].route.at(20).point, facing: stops[1].route.at(20).heading });
yield ace.land(stops[2]);        // takes off, finds a way between the mountains, lands
ace.flyTo([4000, -2000], { height: 900, kmh: 200 });   ace.fly(route, { height: 300 });
ace.join(plane, { right: 25, back: 15, up: 0 });       // formation, in metres
enemy.hunt(plane, { distance: 90 });
```
The bot: `autopilot(g, s, pad) { pad.land(s.stops[s.next].route); }` flies the player's aircraft with what a player can press: takes off, crosses the
mountains, lands, goes round again if it must. A game with several stops needs nothing else. A leg of 3 km takes it 90 to 150 s with the turn on the
ground, more when the next strip lies much higher; it touches down at 1 to 3 m/s. `pad.flyTo([x, z], { height: 600 })` only flies there.
