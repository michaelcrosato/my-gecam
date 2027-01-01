# g.place: roads, tracks, airfields

Six places in one call each. All come from a `seed` (another seed is another road), look right by day and by night, light their own
lamps after dark, and switch far pieces off by themselves. Set the time with `date`, the weather with `weather` in game().

```ts
const road = g.place.expressway({ km: 16, seed: 4, tunnels: 3 });         // Tokyo 1993, closed loop, traffic on the left
const fast = g.place.expressway({ km: 20, seed: 4, bends: 'sweeping' });  // the same city, built for 280 km/h: see "Driving fast"
const pass = g.place.mountainRoad({ km: 6, seed: 3, tunnels: 1 });        // hairpins up and over; style: 'japan' | 'alpine', forest: 'cedar' | 'mixed' | 'autumn'
const track = g.place.raceTrack({ layout: 'forest_ring' });               // also 'hill_park' 'airfield'; or points: [[-300, 0], [300, 0], [380, 250], ...]
const speedway = g.place.raceTrack({ layout: 'oval', km: 1.1, banking: 18 }); // American short track, left turns only: 0.9 to 1.6 km, 12 to 24 degrees
const hw = g.place.highway({ scene: 'desert', km: 14 });                  // or 'suburb'; American, closed loop; with along it has two ends
const lane = g.place.countryRoad({ along: [[0, 0], [80, -40], [210, -60]] }); // or km and seed; style 'us' | 'eu', surface 'paved' | 'gravel', season 'summer' | 'autumn'
const field = g.place.airfield({ length: 1100, heading: 90, at: [0, 0] });    // surface 'paved' | 'grass', parked: 6 aircraft
```
A city goes to bed: of the windows lit at eight in the evening 95 of 100 still are at midnight, 60 at two, 30 at four, by `g.sky.time`.
More options: expressway and highway `lanes` (per direction, default 3 and 2), expressway `style: 'mixed' | 'city' | 'bay'` (what stands beside it; no tunnels on the bay); raceTrack `width`, `crowd` 0..1;
Your own course: `along` (mountainRoad, highway, countryRoad) and `points` (raceTrack) are `[x, z]` or `[x, height, z]`. Lengths: expressway and highway 4 to 40 km, mountainRoad 1 to 16, countryRoad 0.1 to 30.
**A road through a wood:** `g.place.forest({ ... }); g.place.countryRoad({ along: [[-134, -128], [20, -123], [134, -130]], land: false })`, in either order. It lies in the ground
with shoulders and banks, painted as the land they lie on, and trees keep off it. `land: false` works on any ground, your own mesh too, and for an airfield as well.

**Routes.** Every place has `route`, the middle line by distance in metres:
```ts
const p = road.route.at(250, -1.6);      // { point, heading, bank, curve }: 250 m along, 1.6 m to the LEFT of the middle line
const q = road.route.nearest(car.position);  // { distance, side }; takes a position or [x, z]
road.route.at(250, road.lane(0))         // middle of the leftmost lane
```
`side` is always **metres to the right**, never a lane number. `bank` in degrees, positive when the right side is lower; `curve` is 1/radius, positive to the right.
A closed route goes round: distances past `route.length` start again. `at(distance)` is exactly the road surface.

| place | besides `route`, `spots`, `object`, `contains(p)` | `spots` |
|---|---|---|
| expressway, highway | `lane(n)` metres to the right of lane n; `opposite` route of oncoming traffic; `zones` `{ from, to, kind, kmh }`; expressway: `tunnels` `{ from, to }`, `ramps` `{ at, on, route }` down to a street (or up: `on`), `route.joints` where the deck thumps | start, straight (the longest begins), tower (the straight that leads to it), tunnel1.., ramp1.., crossing1.., bridge (highway: start) |
| mountainRoad | `route` the whole two-lane road (to race on, and for traffic in both directions); `ours`, `oncoming` one lane each, in its own direction; `hairpins`, `tunnels`, `height(x, z)` | start, pass, shrine, hairpin1.., tunnel1.., end |
| countryRoad | `route`, `ours`, `oncoming`, `height(x, z)` | start, farm1.., end |
| raceTrack | `line` the racing line (give drivers the `track` itself), `pit` lane, `stalls(n)` where a car stops in it (`stallCount`), `corners` `{ at, from, to, right, radius }`, `sectors`, `grid(n)` start places, `lights = 'off' \| 'red' \| 'yellow' \| 'green'`, `height(x, z)` | start, pit, corner1.., stand1..; paddock; oval: tower, infield, flagstand |
| airfield | `route` the runway, `taxiway`, `heading`, `height(x, z)` | threshold, far_threshold, apron, hangar, tower, office, pump, windsock, gate |

Race tracks and mountainRoad also know where television would stand: `route.cameras` is a list of `{ position, from, to }` in metres along the route,
without gaps, each with a free view of its stretch. `g.cam.trackside(track.route, car)` can use them.
A spot is a point on the road (or in front of the building): `const d = road.route.nearest(road.spots.tunnel1).distance`.

**Driving fast.** `bends` says how the expressway turns: `'city'` (default) has corners for 110 to 220 km/h and is fast only along the bay; `'sweeping'` (from 8 km) has no
bend under 700 m and straights of 600 to 1500 m; `'mixed'` (from 10 km) has stretches of both, to brake for. For a duel at 280 km/h take the road above,
`{ km: 20, seed: 4, bends: 'sweeping' }`: a lap is 20.0 km, 4:20 at 280 km/h; a `coupe_jp` with `tune: { power: 1.6 }` averages 270 on an empty road; among 7 to 10 cars per km a very good driver averages 230 to 260 and is held up now and then. It starts on a straight
towards the orange tower. Tunnels: 1354-2332 m, 6184-6713 (a bend to the left inside, then the longest straight), 9618-10043. Long straights begin at 3400 (1.3 km), 6495 (1.5 km),
10825 (1.3 km), 13930 and 17675 (1.4 km each, along the bay); bridge at 16373. Tightest bend: 4712-5444, to the right, good for 305 km/h. Seeds 1, 6, 17 and 19 are as good.
On any road, track or pass (`g.vehicles.follow` brakes by itself; `zone.kmh` is the same for a whole zone):
```ts
road.route.straights(900)                    // [{ from, to }, ...]: where it runs straight for at least 900 m
const at = road.route.nearest(car.position).distance, safe = road.route.limit(at, 0.9, 300);  // km/h for the tightest bend of the next 300 m, at 0.9 g
if (car.kmh > safe + 10) g.ui.tell('BRAKE');  // grip: road car 0.9, in rain 0.65. limit(at) alone is the bend right here; 400 = flat out
```

A race with grid, lights, laps, places and pit stops is one call, see `./gecam help vehicles`: `g.vehicles.race(track, { cars, laps: 10 })`. By hand
(the others get their drivers with the green light, or they are off before it):
```ts
const track = g.place.raceTrack({ layout: 'hill_park' });
const cars = [0, 1, 2, 3].map((n) => g.vehicles.add('touring_car', { at: track.grid(n).point, facing: track.grid(n).heading }));
g.player.drive(cars[0]); g.cam.trackside(track.route, cars[0]); track.lights = 'red';
g.after(4, () => { track.lights = 'green'; for (const c of cars.slice(1)) c.driver = g.vehicles.follow(track, { skill: 0.9 }); });
```
Night traffic: `g.vehicles.traffic(road.route, { perKm: 6, kmh: 90 }); g.vehicles.traffic(road.opposite, { perKm: 8, kmh: 90 });`

Good to know
- Solid: land, pavement, walls, rails, houses, piers, garages, stands, trucks, parked cars and aircraft, tree trunks. Nothing stops at leaves, bushes, wire fences, signs, marker posts, cones and spectators.
- Start cars with `road.route.at(d, road.lane(1)).point`. [x, z] beside a road is the meadow there; on the expressway it is the deck, not the street below.
- Rain (`weather: 'rain'`) at night is the best look of all; fog suits the mountain. Lamps, signs and windows go on by themselves at dusk.
- expressway, mountainRoad and countryRoad turn the moonlight down so that lamps matter; set `g.sky.moonlight` afterwards if you want more.
- Cost: about 1 ms of processor and 2 to 5 ms of light per picture, 3 seconds to load. One place with its own land per game: they all start around [0, 0]; only `airfield` has `at`.
Mistakes people make: a lane number as `side`; points of a track that are not in driving order; a car on `route` of a mountain road with side 0, which is the middle of the road (use `pass.ours`).
