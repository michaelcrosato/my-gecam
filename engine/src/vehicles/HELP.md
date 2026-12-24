# g.vehicles - cars, vans, trucks, motorcycles: driven, chased, raced, crashed (aircraft: `gecam help flight`)

```ts
const road = g.place.expressway({ km: 12 }), p = road.route.at(0, road.lane(1));
const car = g.vehicles.add('coupe_jp', { at: p.point, facing: p.heading, color: '#1b1d22', tune: { power: 1.5 } });
g.player.drive(car);                                             // controls: 'drive' in game({ ... }); camera beside the driver's head
g.vehicles.traffic(road.route, { perKm: 7, kmh: 90 });           // ordinary cars around the camera, for as long as the game runs
```
**Ids** (numbers follow road tests; pictures: `./gecam look coupe_jp gt_jp`)
USA `sedan_us` 1984 `sedan_us_old` 1980 V8 `wagon_us` `police_us` `taxi_us` `van_us` `pickup_us` `truck_box` `ambulance_us` `fire_engine` `bus_city` |
Japan `sedan_jp` `coupe_jp` 230 km/h `gt_jp` 250, four-wheel drive `fastback_jp` 234 `police_jp` `taxi_jp` `truck_jp` |
Europe `sedan_eu` 214 `hatch_eu` hot hatch `compact_eu` | racing `touring_car` `stock_car` | `motorcycle` `jeep_army` `carrier_army` (tracks) |
wrecks `wreck_crashed` `wreck_burnt` `wreck_rusty` `wreck_jp`; any id becomes one with `wear: 'rusty' | 'burnt' | 'crashed'`.

**add** options: `at`, `facing` (heading or place), `color` '#rrggbb' or a name (else what was common then), `plate` text, `dirt` 0..1, `speed` in m/s it already has,
`driver`, `parked: true` (engine off, nobody in it), `tune`: factors, 1 = as built: `power grip mass brakes gearing stiff drag steer balance`, and `down` 0..1 (race car wings).

**Read** `car.speed` m/s along the nose, `car.kmh`, `car.rpm`, `car.gear` (-1 reverse), `car.position`, `car.velocity`, `car.heading` degrees, `car.slide` 0..1 tyres sliding,
`car.lateral` g to the right, `car.onGround`, `car.surface` ('asphalt' 'grass' 'gravel' ...), `car.upsideDown`, `car.damage` 0..1 (engine loses power, lamps and glass break), `car.wrecked`.
**Set** `car.lights = 'off' | 'low' | 'high'` (drivers switch them on at night by themselves), `car.indicator`, `car.siren = true`, `car.beacon = true` (lamps only), `car.horn(0.5)`,
`car.place(at, facing, speed)` to move it, `car.fragile = 0.3` for a tough one, `car.controls = { steer: -1..1, throttle, brake, handbrake }` when nobody drives, `car.remove()`.
`g.vehicles.help = 'easy' | 'normal' | 'off'`: how much the player's car catches slides. `g.player.drive(car, { gears: 'manual' })`: E and Q shift.

**Drivers.** Give one with `car.driver = ...`, at any time, also at full speed; `null` lets go. Make it once and keep it, not in every `update`.
```ts
car.driver = g.vehicles.follow(road.route, { kmh: 90, lane: 1 });          // traffic manners: keeps the lane, indicates, overtakes (overtake: false never does)
car.driver = g.vehicles.follow(track.line, { skill: 0.9 });                // no lane and 150 km/h or more: races. Racing line, brakes late, finds gaps
cop.siren = true; cop.driver = g.vehicles.chase(car, { distance: 8, skill: 0.9 });   // takes the way you took; ram: true hits you
```
`skill` 0..1 is the share of the car's grip it uses in bends and how few mistakes it makes: 0.95 a professional (98 %, hardly ever touches anybody), 0.85 quick (88 %),
0.7 careful (76 %), 0.5 slow (60 %). Two equal cars, 0.95 against 0.85: 200 m apart after about 80 s. To make a rival faster, `tune` its car as well.
Your own driver is `{ step(car, dt) { car.controls.throttle = 1; ... } }`. Several police cars: give each another `distance` (6, 14, 25), one of them `ram: true`.

**traffic**(route, o): `perKm` cars per km, `kmh`, `ids` (default: the everyday cars your game names, those of the country first), `oncoming: 'left' | 'right'` puts cars of
the other direction on that half of a two-way road. Returns `{ count, stop() }`. Up to 90 cars.

**race**(route, o): puts everybody on the grid, holds them until the lights go out, counts laps, places and gaps. Cars without a driver get one, except the player's.
```ts
const race = g.vehicles.race(track.line, { cars: [mine, ...others], laps: 5, countdown: 5, skill: 0.85 });   // or km: 8 on a road with two ends
race.countdown  race.state /* 'grid' 'racing' 'over' */  race.time  race.standings  // leader first: { car, place, lap, distance, gap (s), best (s), finished, out }
race.of(mine).place;   race.lead(mine, rival);  /* metres ahead */   race.onEvent = (what, who) => { ... };   // 'lights' 'go' 'lap' 'finish' 'out'
```
**Camera** `g.cam.mount(car, name)`: `driver` beside the driver's head | `eyes` | `passenger` | `rear` back seat | `dash` | `behind` out of the back window | `face` the driver |
`bonnet` `bumper` `roof` `tail` `chase` | `wheel_fl` `wheel_fr` `wheel_rl` `wheel_rr`. From outside: `g.cam.trackside(track.route, car)`, `g.cam.helicopter(car)`.

A police chase, complete:
```ts
const road = g.place.highway({ scene: 'desert', km: 10 }), at = (d) => { const p = road.route.at(d, road.lane(1)); return { at: p.point, facing: p.heading }; };
const suspect = g.vehicles.add('sedan_us_old', { ...at(120), driver: g.vehicles.follow(road.route, { kmh: 170, skill: 0.75 }) });
const mine = g.vehicles.add('police_us', at(60)), partner = g.vehicles.add('police_us', at(30));
g.player.drive(mine); mine.siren = true; partner.siren = true; partner.driver = g.vehicles.chase(suspect, { distance: 14 });
g.vehicles.traffic(road.route, { perKm: 4, kmh: 85, ids: ['sedan_us', 'pickup_us', 'van_us'] });
// update: if (suspect.wrecked || (suspect.kmh < 5 && g.time > 20)) g.end({ won: true });
```
What you get without asking: engine, tyre and crash sounds, skid marks, smoke, dents, broken lamps, steam, rumble and triggers of the pad, people hurt when hit, a figure at the wheel.
Headlights: a tap flashes them, holding the button switches them. `reset` puts the player back on the road.

Mistakes people make: `[x, z]` for a car on a bridge or expressway (use `route.at(d, side).point`); a new driver in every `update`; setting `controls` of a car that has a driver;
`lane` or less than 150 km/h for a race driver (that is traffic); mixing up `speed` (m/s) and `kmh`; more than about 20 cars close together (traffic hides the rest).
