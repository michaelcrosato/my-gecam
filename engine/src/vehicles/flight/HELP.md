# Aircraft: g.vehicles.add('bush_plane', ...) - cockpits, flying, pilots, strips

```ts
const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), [home, ...stops] = land.strips;
const plane = g.vehicles.add('bush_plane', { at: home });                                 // ready to take off there, engine running, pilot in the seat
g.vehicles.add('jet_fighter', { at: [0, 900, 0], facing: 90, speed: 200 });               // in the air: a height and a speed in m/s
g.player.fly(plane);   g.cam.mount(plane, 'shoulder');                                    // controls: 'fly' in game({ ... })
plane.homing = stops[0];                                                                  // the needle leads there, see "Leading a stranger"
```
`bush_plane` 1950s high-wing single, big tyres, mail bags | `trainer` | `crop_duster` radial sprayer, one seat | `twin_prop` 19-seat commuter |
`jet_fighter` 1980s, radar and head-up display | `helicopter`. Name the id as a plain string, so that it gets packed. Its type: `import { game, type Aircraft } from 'gecam'`.
Options: `at` a place or a strip; on a strip `from: 'start'` (the way one lands there), `'end'` (from the far end back) or about which way in degrees, else the
quicker way out (hills, slope, wind, where `homing` lies); `facing`, `speed`, `base: '#cfae4a'` its ground colour (line and letters follow; a story has one and the same plane in it, without it the lot
paints a new one every time), `color` of the line, `plate: 'N3192J'` (jet and helicopter come ready painted), `parked: true` (engine off, empty; it starts for the player or a pilot
who takes over), `pilot: { name: 'Walt', voice: 'man_gravel' }` (captions, `plane.pilot.say()`), `'woman_leather_jacket'`, both with `id`, or `false`, `dirt` 0..1 (paint and
glass), `units: 'mph' | 'knots' | 'kmh'` on the dials, `fuel` 0..1, `load` in kg (up to bush_plane 420, trainer 300, crop_duster 1100, twin_prop 1500, jet_fighter 2600,
helicopter 1300; more stays behind), `gear: 'skis'` (single-engined ones, for snow), `assist: 'expert'`, `levels: true` (let go, the wings come level),
`tune: { power: 1.2, drag: 0.9, weight: 1.1 }`, `dials: 1.4`, `thirst: 8`, `icing: 3` (both below), `note: ['MAIL RUN', 'Loon Lake 240']` on the card taped to the
panel, but in jet and duster (else the strips of the country, with the course from one to the next). Aircraft take no `driver`: see pilots. On the ground they are solid.
**Mounts** for `g.cam.mount(plane, name)`: `shoulder` behind the pilot: horizon, nose and dials | `driver` his own eyes, most of the view | `passenger` (these three
with a wide lens of 56 degrees, as crews use in a cockpit; `{ fov: 46 }` takes another) | `cabin` `rear` | `dash` ahead without the panel | `face` looks at the pilot |
`window` him and whoever stands at his window | outside `strut` (not helicopter, not jet) `wing_l` `wing_r` `nose` `tail` `roof` `belly` `gear`. From the ground: `g.cam.tripod([30, 2, 0], plane)`.
`plane.mount('shoulder').position.x += 0.05` moves one (metres; right, up, back; the roof is 20 cm above it). On film the crew sets the iris for the view outside; video
cameras set their own. `plane.fill` (1.6) is the lamp that lights pilot and dials to match, by day and by night, 0 none; `g.cam.exposure` makes the whole picture lighter or darker.
The view outside is what a flying game is looked at for: a low sun from the side and broken clouds. Into the sun through a dirty windscreen one sees little.
The sun also makes the picture inside: 30 to 80 degrees off the nose, best to the right, and 5 to 25 high it rims the pilot and rakes over dash and cowling; behind the
plane it leaves everything inside flat. `g.sky.sun.azimuth - route.at(0).heading` says it for the main leg, `g.sky.sun.altitude` the height: move `date` or `g.sky.time` until it fits.
**The panel** (the jet has its own). Upper row: horizon, airspeed, altimeter, radio compass, fuel; the duster's radio compass is below. `dials` is their size,
1 as in a real cockpit to 1.5; at 1.4, the default, they can be read on 16 mm film from `shoulder`. Airspeed in `units`: green is normal flight, the strip of
white tape is the approach speed. Altimeter: feet above the sea, in figures too. Radio compass: the heading stands under the white mark, the orange arrow
points where `plane.homing` leads, straight up when that lies ahead; while it is null the arrow rests at three o'clock and a red OFF shows. Fuel: a red lamp below 12 %.
**Leading a stranger.** With a strip as `homing` the arrow leads between the mountains onto its line, 1300 m before the better end, and down to it. Of 40 test
beginners in the bush plane all arrive that way; with a needle at the strip's middle (`homing = strip.position`) 11. `plane.approach` is the rest of the talk-down:
```ts
const way = plane.approach;   // null while homing is no strip. { point /* to fly to */, turn /* degrees, left < 0 */, left /* m to where the strip begins */, above /* m */, final, say }
if (way?.final) hint('Hold {throttle-} and let it sink');                   // in line with it: time to come down
if (way?.say && way.say !== s.said) walt(LINES[(s.said = way.say)]);        // 'climb' 'high' 'low' 'fast' 'missed' (round again: full power, follow the needle); while 'low' stands, say it again every few seconds
```

**What a game reads and does**
```ts
plane.altitude  .height /* above ground */  .airspeed  .speed  .verticalSpeed   // metres and m/s; a dial in mph shows airspeed * 2.24
plane.pitch  .bank  .heading       plane.fuel  .ice  .frost /* on the glass */  .inCloud    // degrees; 0..1
plane.onGround  .stalled  .damage  .wrecked  .cause /* in words, once wrecked */       plane.flaps = 2;   plane.wheels = false;   // notches 0..3; wheels that fold away
plane.warning        // danger, for a shout: 'stall' 'ground' 'fast' 'steep' or null. Horn and shaking come by themselves
plane.helping        // what 'gentle' does right now: 'landing', 'slope' (turns away from one), null
plane.lastLanding    // { verticalSpeed, centre, distance, onStrip, speed, roll }: metres, m/s. Under 1 m/s down is smooth, from 2 on it costs a little, from 3.3 on
                     // each m/s 0.14 of `damage`, over 6.3 all. Propeller or nose into something at speed is a wreck at once; broken, on its back or belly: 2 s after it lies still
plane.strips.push(route);   // only for a strip of your own making: pilots know those of wilderness() and airfield(), and lastLanding is measured on them
plane.fuel = 0.4;  plane.ice = 0;  plane.frost = 0.6;   plane.air.roughness = 0.5;   // may be set as well; bumps in the air, for all aircraft
plane.homing = next;  plane.lineUp();   plane.lineUp(strip, { from: 'end' });   // between two legs, in a cut: turned round where it stands, or on another strip, ready to go, without ice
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
**How it flies.** Buttons of 'fly': `stick`, `throttle` (moves a lever, 1.8 s from end to end), `rudder`, `airbrake` (the wheel brakes on the ground; with the gentle help {throttle-} held on brakes as well), `flaps` (next
notch), `gear`, `boost` (afterburner), `fire`, `missile`, `camera`; `glance` looks round from the seat, `zoom` looks closer, both by themselves.
`gentle` (default) is for people who have never flown. The stick bends its path and leans it over, a tap only a little, and so do the rudder's keys; let go, it keeps the climb, descent or
turn it had (`plane.levels = true`: no turn). It never stalls, does not sink into the ground (push for 2 s: down to the grass; go on: into it) and turns from slopes it
cannot climb. With the throttle under two thirds, a strip within 1.9 km, the nose towards it or its line and room to turn onto that, it lands: turns in, lets flaps and wheels out, glides to the
beginning, rounds out, touches at about 1 m/s, brakes. Too low on that way, full power brings it up to the strip (above it, full power goes round). The stick overrules all of that; whoever moves the flaps himself keeps them. `plane.lands = false`: finding the line and the way down are the
player's, only the last metres stay soft. A helicopter stays where it is.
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
The bot: `autopilot(g, s, pad) { pad.land(s.stops[s.next]); }` flies the player's aircraft with what a player can press: takes off, crosses the mountains, lands, goes
round again if it must. A game with several stops needs nothing else. A leg of 3 km takes it 90 to 150 s with the turn on the ground, more when the next strip lies much
higher; it touches down at 1 to 3 m/s. `pad.flyTo([x, z], { height: 600 })` only flies there. It is too good to show whether a stranger can play:
`pad.land(stop, { like: 'beginner' })` is somebody who has never flown, late, clumsy, and goes by your `homing` and what `approach` says. `./gecam play <game> --runs 10` counts.
