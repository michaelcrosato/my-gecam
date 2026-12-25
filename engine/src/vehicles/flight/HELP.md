# Aircraft: g.vehicles.add('bush_plane', ...) - cockpits, flying, pilots, strips

```ts
const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), [home, ...stops] = land.strips;
const plane = g.vehicles.add('bush_plane', { at: home });                                 // ready to take off there, engine running, pilot in the seat
g.vehicles.add('jet_fighter', { at: [0, 900, 0], facing: 90, speed: 200 });               // in the air: a height and a speed in m/s
g.player.fly(plane);   g.cam.mount(plane, 'shoulder');                                    // controls: 'fly' in game({ ... })
```
`bush_plane` 1950s high-wing single, big tyres, mail bags | `trainer` | `crop_duster` radial sprayer, one seat | `twin_prop` 19-seat commuter |
`jet_fighter` 1980s, radar and head-up display | `helicopter`. Name the id as a plain string, so that it gets packed. Its type: `import { game, type Aircraft } from 'gecam'`.
Options: `at` a place or a strip; on a strip `from: 'start'` (the way one lands there), `'end'` (from the far end back) or about which way in degrees, else the
better way out; `facing`, `speed`, `color`, `plate`, `parked: true` (engine off, empty; it starts for the player or a pilot who takes over),
`pilot: 'woman_leather_jacket'` or `false`, `dirt` 0..1 (paint and glass), `units: 'mph' | 'knots' | 'kmh'` on the dials, `fuel` 0..1, `load` in kg,
`gear: 'skis'` (single-engined ones, for snow), `assist: 'expert'`, `tune: { power: 1.2, drag: 0.9, weight: 1.1 }`, `dials: 1.4`, `thirst: 8`, `icing: 3`
(both below). Aircraft take no `driver` to fly by themselves: see pilots. On the ground they are solid: people walk round them, cars hit them.
**Mounts** for `g.cam.mount(plane, name)`: `shoulder` behind the pilot: horizon, nose and dials | `driver` his own eyes, most of the view | `passenger` `cabin` `rear` |
`dash` ahead without the panel | `face` looks at the pilot | `window` him and whoever stands at his window | outside `strut` `wing_l` `wing_r` `nose`
`tail` `roof` `belly` `gear`. From the ground: `g.cam.tripod([30, 2, 0], plane)`. `plane.mount('shoulder')` is that place as an Object3D: `plane.mount('shoulder').position.x += 0.05` moves it (metres; right,
up, back). On film the crew sets the iris for the view outside; video cameras set their own. Pilot and dials are lit to match either, from morning through dusk
to night: `plane.fill` (1.6) is the lamp in the cabin, 0 none; `g.cam.exposure` makes the whole picture lighter or darker.
The view outside is what a flying game is looked at for: a low sun from the side and broken clouds. Into the sun through a dirty windscreen one sees little.
**The panel** (the jet has its own). Upper row: horizon, airspeed, altimeter, radio compass, fuel; the duster's radio compass is below. `dials` is their size,
1 as in a real cockpit to 1.5; at 1.4, the default, they can be read on 16 mm film from `shoulder`. Airspeed in `units`: green is normal flight, the strip of
white tape is the approach speed. Altimeter: feet above the sea, in figures too. Radio compass: the heading stands under the white mark, the orange arrow
points at `plane.homing`, straight up when it lies ahead; while `homing` is null it rests at three o'clock and a red OFF shows. Fuel: a red lamp below 12 %.

**What a game reads and does**
```ts
plane.altitude  .height /* above ground */  .airspeed  .speed  .verticalSpeed   // metres and m/s; a dial in mph shows airspeed * 2.24
plane.pitch  .bank  .heading       plane.fuel  .ice  .frost /* on the glass */  .inCloud    // degrees; 0..1
plane.onGround  .stalled  .damage  .wrecked  .cause /* in words, once wrecked */       plane.flaps = 2;   plane.wheels = false;   // notches 0..3; wheels that fold away
plane.warning        // what to shout: 'stall' 'ground' 'fast' 'steep' or null. Horn and shaking come by themselves
plane.lastLanding    // { verticalSpeed, centre, distance, onStrip, speed, roll }: metres, m/s. Under 1 m/s down is smooth, from 2 on it costs a little, from 3.3 on
                     // each m/s 0.14 of `damage`, over 6.3 all. Broken for good (propeller, wing, on its back) it counts as wrecked after 5 s
plane.homing = stops[0].position;   // radio compass needle
plane.strips.push(route);   // only for a strip of your own making: pilots know those of wilderness() and airfield(), and lastLanding is measured on them
plane.fuel = 0.4;  plane.ice = 0;  plane.frost = 0.6;   plane.air.roughness = 0.5;   // may be set as well; bumps in the air, for all aircraft
plane.lineUp();   plane.lineUp(strip, { from: 'end' });   // between two legs, in a cut: turned round on the strip it stands on, or on another, ready to go, without ice
yield plane.meets(june);        // a person walks up to the pilot's window and they look at each other; `g.cam.attend(june)` turns the camera to her
plane.fail('carburettor');      // for the story: ices up until your key does `plane.carbHeat = true`. Also 'engine' 'electrics' 'leak' (tanks), { seconds, power }; gives a Done
plane.mend();                   // everything as good as new, or one thing: mend('engine')
```
**How fast things run out.** As in reality, which is too slow for a game of ten minutes. `thirst` and `icing` are times real, on `add` or later (`plane.icing = 3`).
Fuel: full tanks last, with the lever at two thirds / full: bush_plane 290 / 200 minutes, trainer 320 / 200, crop_duster 115 / 80, twin_prop 255 / 170,
jet_fighter 95 / 50, helicopter 135 / 100. They start three quarters full. `fuel: 0.3, thirst: 8` gives the bush plane about ten minutes.
Ice: deep in cloud between 0 and -22 °C the glass is blind after 90 s (`frost` 1) and the wings are dangerous after 4 minutes (`ice` 1). In the clear the glass
is free again after 2 minutes, the wings after 12, both within a minute above freezing.
Carburettor, piston engines only: in damp air around 6 °C ice chokes it, in 2 minutes with the lever closed, 4 at cruise. `plane.engine.carbIce` 0..1, the
manifold needle sinks, the engine coughs and loses power. `plane.carbHeat = true` melts it in 11 s; 'auto' (default): the pilot sees to it in `gentle`.
**How it flies.** Buttons of 'fly': `stick`, `throttle` (moves a lever, 1.8 s from end to end), `rudder`, `airbrake` (the wheel brakes on the ground), `flaps` (next
notch), `gear`, `boost` (afterburner), `fire`, `missile`, `camera`; `glance` looks round from the seat, `zoom` looks closer, both by themselves.
`gentle` (default) is for people who have never flown. The stick bends its path and leans it over, a tap only a little; let go, it keeps the climb, descent or
turn it had. It never stalls, does not sink into the ground (push for 2 s: down to the grass; go on: into it) and turns from slopes it cannot climb. With the
throttle back near a strip it turns onto its line, glides to its beginning, rounds out, touches at about 1 m/s and brakes. The stick overrules all of that. A helicopter stays where it is.
`expert`: stick and rudder as they are, with stall, wing drop, spin, torque and slip.
Bush plane, speeds in knots (mph): lifts off at 52 (60), climbs best at 76 (87), cruises at 124 (143), approach 64 (74), stalls at 54 (62), 48 (55) with full flaps.
It takes off in 200 to 250 m and stops in 150 m at sea level; count half as much again at 2000 m. Wind, gusts, up- and downdraughts at ridges and bumps under
cloud come from `g.sky.wind`, `g.sky.weather` and the land. In cloud below freezing, ice gathers on wings (heavier, slower, stalls sooner) and glass.
Speeds of the others, approach / cruise in knots: trainer 62 / 105, crop_duster 70 / 101, twin_prop 103 / 204, jet_fighter 156 / 408, helicopter 43 / 101.
**Pilots.** An aircraft can fly itself, from wherever it stands; each call gives something to wait for:
```ts
const ace = g.vehicles.add('trainer', { at: stops[1] });
yield ace.land(stops[2]);        // takes off, finds a way between the mountains, lands
ace.flyTo([4000, -2000], { height: 900, kmh: 200 });   ace.fly(route, { height: 300 });
ace.join(plane, { right: 25, back: 15, up: 0 });       // formation, in metres
enemy.hunt(plane, { distance: 90 });
```
The bot: `autopilot(g, s, pad) { pad.land(s.stops[s.next].route); }` flies the player's aircraft with what a player can press: takes off, crosses the
mountains, lands, goes round again if it must. A game with several stops needs nothing else. A leg of 3 km takes it 90 to 150 s with the turn on the
ground, more when the next strip lies much higher; it touches down at 1 to 3 m/s. `pad.flyTo([x, z], { height: 600 })` only flies there.
