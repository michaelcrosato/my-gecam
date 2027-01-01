# g.vehicles - cars, vans, trucks, motorcycles: driven, chased, raced, crashed (aircraft: `gecam help flight`, boats: `gecam help boats`)

```ts
const road = g.place.expressway({ km: 12 }), p = road.route.at(0, road.lane(1));
const car = g.vehicles.add('coupe_jp', { at: p.point, facing: p.heading, color: '#1b1d22', tune: { power: 1.5 } });
g.player.drive(car);                                             // controls: 'drive' in game({ ... }); camera beside the driver's head. On foot as well: g.player.boards(car), `help input`
g.vehicles.traffic(road.route, { perKm: 7, kmh: 90 });           // ordinary cars around the camera, for as long as the game runs
```
**Ids** (numbers follow road tests; pictures: `./gecam look coupe_jp gt_jp`): USA `sedan_us` 1984 `sedan_us_old` 1980 V8 `wagon_us` `police_us` `taxi_us` `van_us` `pickup_us` `truck_box` `ambulance_us` `fire_engine` `bus_city` |
Japan `sedan_jp` `coupe_jp` 230 km/h `gt_jp` 250, four-wheel drive `fastback_jp` 234 `police_jp` `taxi_jp` `truck_jp` | Europe `sedan_eu` 214 `hatch_eu` hot hatch `compact_eu` |
racing `touring_car` `stock_car` | `motorcycle` `jeep_army` `carrier_army` (tracks) `golf_cart` (electric, 25 km/h, no doors) | wrecks `wreck_crashed` `wreck_burnt` `wreck_rusty` `wreck_jp`; any id becomes one with `wear: 'rusty' | 'burnt' | 'crashed'`.

**add** options: `at`, `facing` (heading or place), `color` '#rrggbb' or a name (else what was common then), `name` for lists and captions, `plate`, `dirt` 0..1,
`cabin` the colour of its dashboard, doors and seats ('#171615', black vinyl; `{ color: '#4a3626', shine: 0.6 }`: street lamps run across it; `mirror: 'wide'`: the one racers clip on, with the lanes beside in it), `sleeves` of whoever drives it: 'sports' 'suit' 'denim' 'hoodie' 'police' 'soldier'
or a colour, '#5a2320' (else what suits the car; both can be set later too), `speed` in m/s it already has (or `kmh`), `driver`, `parked: true` (engine off, until somebody takes the wheel), `tune`: factors, 1 = as built:
`power grip mass brakes gearing stiff drag steer balance`, and `down` 0..1 (race car wings). A car that nobody drives stands with its brake on, on hills too, also the one the player gets out of, until somebody drives it or hits it hard. `car.parked = true` after `g.player.drive(car)`: it will not start.
Racing cars paint themselves, each differently: colours, design, invented sponsors, number. Or say it, whole or in part: `number: 43`, `livery: { base: '#12357e', second: '#f0c01a', third: '#fff', design: 'plain' | 'stripe' | 'split' | 'flash' | 'bands' | 'fade', sponsors: ['TORVANE TYRES', 'BRASKO OIL'] }`. Police cars and taxis: `livery: { town: 'Harlan County' }`; a golf cart, on nose and tail: `livery: { name: 'DUCK 1' }`.
**Read** `car.speed` m/s along the nose, `car.kmh`, `car.rpm`, `car.gear` (-1 reverse), `car.position`, `car.velocity`, `car.heading` degrees, `car.slide` 0..1 tyres sliding, `car.lateral` g to the right, `car.draft` 0..1 in a slipstream,
`car.tyres` and `car.fuel` 1..0, `car.onGround`, `car.surface` ('asphalt' 'grass' ...), `car.upsideDown`, `car.damage` 0..1 (loses power, lamps and glass break), `car.wrecked`, `car.contact` the hardest blow of this step: `.speed` m/s (0: none), `.surface`, `.car` the other one. Distance, side and lane: `road.route.nearest(car.position)`.
**Set** `car.lights = 'off' | 'low' | 'high'` (drivers switch them on at night by themselves), `car.indicator`, `car.siren = true`, `car.beacon = true` (lamps only), `car.horn(0.5)`, `car.place(at, facing, speed)`, `car.fragile = 0.3` for a tough one,
`car.grip = 0.5` on oil (1 as built), `car.limit` m/s, `car.puncture('fr')`, `car.remove()`; `car.push(x, y, z)`, newtons, in every `update` while wind or rope pull; and when nobody drives `car.controls = { steer: -1..1, throttle: 0..1, brake: 0..1, handbrake: true }`, backwards with `gear: -1`. `g.vehicles.help = 'easy' | 'normal' | 'off'`: how much the player's car catches slides.

**Doors.** `car.door('driver').open()`, `.open(1.2, 0.5)` in 1.2 s half of the way, `.close()`; as well 'passenger' 'back_left' 'back_right' 'boot' 'bonnet' (`car.boot`, `car.bonnet`: null where there is none). `car.doors` is all of them, empty where nothing opens, `car.door('driver').wind()` winds its window down, `.wind(0)` up again, `.window` says how far it is (0 to 1), and `car.doorless` says why (motorcycles, stock cars, the bus). People get in and out by them, up the step of a lorry too, and over the side of a golf cart or a jeep.
There is an engine under every bonnet, the back doors of vans slide, and the lamp inside goes on. `.amount` 0..1 (set it while something of yours holds it: `.hand = me`, then `null`), `.isOpen`, `.moving`, `.locked = true`, `.room()` how far it opens beside a wall. Open they are in people's way, light falls in, a car that hits one throws it shut;
nobody opens one above 7 km/h, and one left open falls shut when the car drives off hard. Where one takes hold, steps and sits is measured on each: `.handle .pull .sill .roof .step .foothold .seat` in the car's own space, `.world(p)` and `.onLeaf(p)` in the world. Ask for `car.doors` in `build`: what the first opening of a kind takes is then done.
In a game's own state a car is a `RoadVehicle`: `import { game, type RoadVehicle } from 'gecam'`.
**Luggage.** `joe.act('load_boot', { on: car, thing: suitcase })` opens the lid, lifts it in and shuts it, several with `thing: [a, b]`; `'unload_boot'` takes out the last one. `car.load(box)` lays something in at once (false where there is no room for it, and the log says why; hatch_eu, compact_eu and fastback_jp have no boot), `car.luggage` is what lies there, the last thing first. It drives along.
**Drivers.** `car.driver = ...` at any time, also at full speed; `null` lets go. `car.driver = joe` sits him at the wheel, and he drives as you set `car.controls` (somebody of yours who drives by himself: `joe.ride(car, 'driver', { climbs: false }); car.driver = g.vehicles.follow(...)`); backwards (`gear: -1`) he turns round by himself to see where he goes. Make one and keep it, not a new one in every `update`. Where a road ends they stop, 12 m before it; at the last one of a list of places they come to rest.
Whoever keeps to a lane, traffic too, minds what else is on the road: he stops for people who stand there or cross (and hoots), waits before a `boom_gate` or a big door that is down, and goes round a car that stands in his lane when nobody comes. Nothing else he sees: lay his way a good metre clear of posts and walls, or he rocks against them for half a minute. What is light does not stop a car: cones, boxes, bins and chairs of the library fly (`loose`, `help world`). `careful: false`: he does not stop. Racers and chasers stop for nobody.
```ts
car.driver = g.vehicles.follow(road.route, { kmh: 90, lane: 1 });          // traffic manners: keeps the lane, indicates, overtakes (overtake: false never does)
car.driver = g.vehicles.follow(street.path, { kmh: 30, lane: 1 });         // or any list of places, across a yard as well, up to the last: lane 1 is 1.5 m right of them, 0 as far left, no lane right along them
car.driver = g.vehicles.follow(track, { skill: 0.9 });                     // a whole track, or no lane and 150 km/h or more: races, uses the whole width
rival.driver = g.vehicles.follow(road.route, { kmh: 270, skill: 0.95, duel: car, ahead: 40 });   // a duel: stays about 40 m in front of you (below 0: behind)
cop.siren = true; cop.driver = g.vehicles.chase(car, { distance: 12 });    // through the traffic you go through, and off the road the way you took; ram: true hits you
```
A **duel** is driven with engine and grip, no strings: he lifts when you fall back, and comes again with an engine as strong as yours and a tenth more, `kmh` too; in the first seconds stronger, to get away. `help: 0`: only what you built, 0.2: a fifth more than that. It takes `kmh: 150` or more and no `lane`; `ahead` and `help` go only with `duel`.
A **chase** lasts as long as you keep it up: he is about as strong as your car whatever he drives, and other cars make room for the siren. `help: 0`: his engine as you tuned it, and a faster car gets away. `skill` 0.95.
`skill` 0..1 is the share of the grip used in bends and how few mistakes: 0.95 a professional (98 %, hardly touches anybody), 0.85 quick (88 %), 0.7 careful (76 %), 0.5 slow (60 %). Close racing: everybody within 0.03. Equal cars, 0.95 against 0.85:
200 m apart after 80 s. Your own driver is `{ step(car, dt) { car.controls.throttle = 1; } }`. **Rain** (`g.sky.wet` 0..1) takes 27 % of the grip, and above 100 km/h up to 30 points more. Drivers know it and slow down; `tune: { grip: 1.3 }` gives a car more of it, wet and dry. It lies on the glass, runs back with speed, and whoever drives has the wipers on; nothing to do for it.
**traffic**(route, o): `perKm`, `kmh`, `ids` (default: everyday cars of the country), `clear: 800` metres of empty road before and behind the player when it begins, and whenever the game puts his car somewhere else, `overtake` the share of
cars that ever change lanes (1; 0.2 is calm), `oncoming: 'left' | 'right'` puts cars of the other direction on that half; on the `route` of a country or mountain road they come both ways by themselves (`false`: one way). On a road with two ends they come in at one and leave at the other, out of sight. Returns `{ count, cars, stop() }`; one of `cars` that you give a driver leaves the traffic and is yours;
`stop()` takes them all away at once, in sight or not: call it in a cut. A driver of 0.9 and more threads through 10 cars per km at 220 km/h; 16 per km at 90 km/h are walls: 180.

**race**(track or route, o): grid, lights, laps, places, gaps, and if you want tyres, petrol, pit stops and yellow flags. Cars without a driver get one, except the player's. For the next heat call it again with the same cars.
```ts
const track = g.place.raceTrack({ layout: 'oval' }), names = ['Kowalski', 'Bodine', 'Tully', 'Reyes', 'Marsh', 'Odom', 'Pruitt', 'Hale', 'Vance', 'Sutter', 'Coyle', 'Ware'];
const cars = names.map((name, i) => { const c = g.vehicles.add('stock_car', { at: [0, 0], name, tune: { power: 1 + (i % 4) * 0.01 } }); c.driver = g.vehicles.follow(track, { skill: 0.94 - (i % 5) * 0.005 }); return c; });
g.player.drive(cars[8]);                                                     // starts ninth
const race = g.vehicles.race(track, { cars, laps: 30, countdown: 5, tyres: true, fuel: true, cautions: true,
  crew: ['mechanic', 'worker_dungarees', 'racing_driver'] });                // six of them change wheels and fill up, at your stop or at the one on the picture
g.ui.race(() => race.board(cars[8]));                                        // lap, position, time, speed, names and gaps as on television
race.onEvent = (what, who) => { if (what === 'yellow' && who) g.ui.caption('CAUTION', who.name, { style: 'race' }); };   // also lights go lap green white pit served finish out
// update: if (race.of(cars[8]).finished !== null) g.end({ won: race.of(cars[8]).place <= 3 });    autopilot: pad.drive(track.route, { skill: 0.97 })
```
Options: whole `laps` or `km` (a road with two ends is raced to its end without it), `countdown` seconds (0: rolling), `skill` for those without a driver, `grid: false` leaves them where they stand; `tyres`, `fuel`: `true` = one stop is needed, or the
laps they last; `cautions`. Read `race.state` 'grid' 'racing' 'over', `.flag`, `.countdown`, `.time`, `.standings` (leader first) and `race.of(car)`: `place lap distance gap` (s) `down` (laps) `best last` `finished out stops pit` ('coming' 'lane' 'served' 'leaving') `wait` (s). `race.lead(a, b)` metres ahead, `race.call(car)` orders a driver in. 20 cars need 13 minutes for 30 laps of the oval.
**Pit stop** for the player: drive down `track.pit`, stop at a stall: 12 to 18 s; full throttle leaves early with what is done. The limiter holds 80 km/h by itself. **Slipstream** works for everybody: up to half the drag behind another car. Worn tyres lose 17 % of their grip, a burst one more than half. Rubbing door to door costs nothing, walls do.

**Camera** `g.cam.mount(car, name)`: `driver` beside the driver's head | `shoulder` over his shoulder: both hands, the dials and the road | `eyes` | `passenger` | `rear` back seat | `dash` | `behind` the road behind | `face` the driver, by night in the light
of a small lamp | `bonnet` `bumper` `roof` `tail` `chase` | `wheel_fl` `wheel_fr` `wheel_rl` `wheel_rr`; in a corner as well: `g.cam.inset({ corner: 'tr' }).mount(car, 'face')`. From outside: `g.cam.trackside(track.route, car)`, `g.cam.helicopter(car)`.
A mounted camera shakes by itself with speed, engine and road, at 250 km/h about a hundredth of the picture's height from one picture to the next, five times as much as at 40: more of it with `g.cam.holder.shake = 1.5`.

```ts
// a police chase, complete
const road = g.place.highway({ scene: 'desert', km: 10 }), at = (d) => { const p = road.route.at(d, road.lane(1)); return { at: p.point, facing: p.heading }; };
const suspect = g.vehicles.add('sedan_us_old', { ...at(120), driver: g.vehicles.follow(road.route, { kmh: 170, skill: 0.75 }) });
const mine = g.vehicles.add('police_us', at(60)), partner = g.vehicles.add('police_us', { ...at(30), driver: g.vehicles.chase(suspect, { distance: 14 }) });
g.player.drive(mine); mine.siren = partner.siren = true; g.vehicles.traffic(road.route, { perKm: 4, kmh: 85, ids: ['sedan_us', 'pickup_us', 'van_us'] });
// update: if (suspect.wrecked) g.end({ won: true });       several police cars: another distance for each (6, 14, 25), one of them ram: true
```
Without asking: tail lamps that are red dots 150 m away by night, engine, tyre and crash sounds, skid marks, smoke, dents, broken lamps, steam, rumble, people hurt when hit, somebody at the wheel whose hands hold it, feed it through and change gear. Player: a tap on the
headlight button flashes, holding it switches; `reset` goes back to where it last stood well, the road first, pressed again further back: at once when he is slower than 30 km/h, stuck, off the road or on his roof, otherwise only held for 0.7 s (it lies beside the headlights); `car.onReset = () => ({ at: p.point, facing: p.heading })` in `build`: where it puts him is yours; `g.player.drive(car, { gears: 'manual' })` shifts with E and Q.
Mistakes people make: `[x, z]` for a car on a bridge or expressway (use `route.at(d, side).point`); a new driver in every `update`; `controls` of a car that has a driver; `lane` or less than 150 km/h for a race driver (that is traffic).
