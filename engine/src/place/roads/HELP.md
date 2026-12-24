# g.place: roads, tracks, airfields

Six places in one call each. All come from a `seed` (another seed is another road), look right by day and by night, light their own
lamps after dark, and switch far pieces off by themselves. Set the time with `date`, the weather with `weather` in game().

```ts
const road = g.place.expressway({ km: 16, seed: 4, tunnels: 3 });         // Tokyo 1993, closed loop, traffic on the left
const pass = g.place.mountainRoad({ km: 6, seed: 3, tunnels: 1 });        // hairpins up and over; style: 'japan' | 'alpine', forest: 'cedar' | 'mixed' | 'autumn'
const track = g.place.raceTrack({ layout: 'forest_ring' });               // also 'hill_park' 'airfield'; or points: [[-300, 0], [300, 0], [380, 250], ...]
const speedway = g.place.raceTrack({ layout: 'oval', km: 1.1, banking: 18 }); // American short track, left turns only: 0.9 to 1.6 km, 12 to 24 degrees
const hw = g.place.highway({ scene: 'desert', km: 14 });                  // or 'suburb'; American, closed loop; along: [[x, z], ...] gives it two ends
const lane = g.place.countryRoad({ along: [[0, 0], [80, -40], [210, -60]] }); // or km and seed; style 'us' | 'eu', surface 'paved' | 'gravel', season 'summer' | 'autumn'
const field = g.place.airfield({ length: 1100, heading: 90, at: [0, 0] });    // surface 'paved' | 'grass', parked: 6 aircraft
```
More options: expressway and highway `lanes` (per direction, default 3 and 2), expressway `style: 'mixed' | 'city' | 'bay'`; raceTrack `width`, `crowd` 0..1;
countryRoad and airfield `land: false` to lie on ground you made before. Points in `along` and `points` are `[x, z]` or `[x, height, z]`; mountainRoad takes `along` too.
Lengths: expressway and highway 4 to 40 km, mountainRoad 1 to 16, countryRoad 0.1 to 30.

**Routes.** Every place has `route`, the middle line by distance in metres:
```ts
const p = road.route.at(250, -1.6);      // { point, heading, bank, curve }: 250 m along, 1.6 m to the LEFT of the middle line
const q = road.route.nearest(car.position);  // { distance, side }
road.route.at(250, road.lane(0))         // middle of the leftmost lane
```
`side` is always **metres to the right**, never a lane number. `bank` in degrees, positive when the right side is lower; `curve` is 1/radius, positive to the right.
A closed route goes round: distances past `route.length` start again. `at(distance)` is exactly the road surface.

| place | besides `route`, `spots`, `object`, `contains(p)` | `spots` |
|---|---|---|
| expressway, highway | `lane(n)` metres to the right of lane n; `opposite` route of oncoming traffic; `zones` and `tunnels` as `{ from, to }`; `route.joints` where the deck thumps | start, tower (the straight that leads to it), tunnel1.., ramp1.., crossing1.., bridge (highway: start) |
| mountainRoad | `route` the whole two-lane road (for racing); `ours`, `oncoming` one lane each (for traffic); `hairpins`, `tunnels`, `height(x, z)` | start, pass, shrine, hairpin1.., tunnel1.., end |
| countryRoad | `route`, `ours`, `oncoming`, `height(x, z)` | start, farm1.., end |
| raceTrack | `line` the racing line (give drivers the `track` itself), `pit` lane, `stalls(n)` where a car stops in it (`stallCount`), `corners` `{ at, from, to, right, radius }`, `sectors`, `grid(n)` start places, `lights = 'off' \| 'red' \| 'yellow' \| 'green'`, `height(x, z)` | start, pit, corner1.., stand1..; paddock; oval: tower, infield, flagstand |
| airfield | `route` the runway, `taxiway`, `heading`, `height(x, z)` | threshold, far_threshold, apron, hangar, tower, office, pump, windsock, gate |

Race tracks and mountainRoad also know where television would stand: `route.cameras` is a list of `{ position, from, to }` in metres along the route,
without gaps, each with a free view of its stretch. `g.cam.trackside(track.route, car)` can use them.
A spot is a point on the road (or in front of the building): `const d = road.route.nearest(road.spots.tunnel1).distance`.

A race with grid, lights, laps, places and pit stops is one call, see `./gecam help vehicles`: `g.vehicles.race(track, { cars, laps: 10 })`. By hand:
```ts
const track = g.place.raceTrack({ layout: 'hill_park' });
const cars = [0, 1, 2, 3].map((n) => { const s = track.grid(n), c = g.vehicles.add('touring_car', { at: s.point, facing: s.heading });
  if (n) c.driver = g.vehicles.follow(track, { skill: 0.9 }); return c; });
g.player.drive(cars[0]); g.cam.trackside(track.route, cars[0]);
track.lights = 'red'; g.after(4, () => { track.lights = 'green'; });
```
Night traffic: `g.vehicles.traffic(road.route, { perKm: 6, kmh: 90 }); g.vehicles.traffic(road.opposite, { perKm: 8, kmh: 90 });`

Good to know
- The expressway leaves the ground: start cars with `road.route.at(d, road.lane(1)).point`, not with [x, z].
- Rain (`weather: 'rain'`) at night is the best look of all; fog suits the mountain. Lamps, signs and windows go on by themselves at dusk.
- expressway, mountainRoad and countryRoad turn the moonlight down so that lamps matter; set `g.sky.moonlight` afterwards if you want more.
- Cost: about 1 ms of processor and 2 to 5 ms of light per picture, 3 seconds to load.
- One road per game: they all start around [0, 0] and two would lie on top of each other. Only `airfield` has `at`.

Mistakes people make: passing a lane number as `side`; calling `at()` with a point (use `nearest`); points of a track that are not in driving order;
putting a car on `route` of a mountain road with side 0 (that is the middle of the road: use `pass.ours`).
