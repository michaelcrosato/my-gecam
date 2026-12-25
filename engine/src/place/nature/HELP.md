# g.place: forest, wilderness, countryside, desert, shore, park, trees - and backdrops

One call makes the whole place: ground, plants, collision, wind, seasons. The game's `date` decides leaves and snow line, `weather`
decides fog and falling snow. North is -Z. Round [0, 0]. `seed: 7` is one place for ever; a `forest` without it follows the run.
Places join: put a wood, park or fields beside or round a building, in any order; nature levels its land at the yard and keeps its trees out.

```ts
const woods = g.place.forest({ size: 150, paths: [[[0, 45], [6, 5], [-20, -45]]], clearings: [{ at: [-20, -45], radius: 9 }] });
g.place.forest({ kind: 'spruce', stream: true, paths: 2, clearings: 1, hills: 0.8, mist: 0.6 });   // numbers: it makes them up
```
`kind`: `autumn` `summer` `bare` (left out, the date chooses), `pine` `spruce` `birch` `rain`. `size` 20..600 m: the part people walk in;
more wood stands round it. `density` 0.5 open .. 1.5 hard to get through. `hills` 0..1. `stream: true` or its points. `mist` 0..1.
`snow` 0..1 (1 by itself when weather is 'snow'). `undergrowth` 0..2.

```ts
woods.spots.path_start  .path_middle  .path_end  .clearing  .clearing2  .stream  .deep     // Vector3, on the ground
woods.trees             // { position, radius }[]: trunks to hide behind (filled on the first step)
woods.paths[0]  woods.height(x, z)    // the path as walked, a point every half metre; height of the ground
woods.clear({ round: [10, 4], radius: 6 });   // keep a place free of plants (in build() only)
woods.scare([12, -8]);  // birds go up; also happens by itself when somebody runs
woods.wild = 0;         // else undergrowth answers every body: bends, rustles (heard in the dark, too), holds the player to 0.7, slaps the lens of whoever runs
```
**Put things in after the forest**: plants are set on the first step and leave room for everything build() has added - cabins, cars,
props, people, the player. Trunks, logs and stones are solid, leaves are not. Night needs a lamp: `g.player.torch.on = true` or `g.cam.lamp = true`.

```ts
const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), [home, ...stops] = land.strips;
const start = home.route.at(20);   // { point, heading }: put the aircraft here
g.ui.goal(`${stops[0].name}, ${stops[0].hint}`);   // "Barrier Bar, gravel bar, uphill, 3 miles north-west"
```
Real country, 30 to 50 km across with mountains far beyond: `alaska_valley` lake, glaciers, spruce | `alps` lakes, meadows, high peaks |
`desert_basin` salt flat, bare ranges | `forest_hills` Appalachian woods and farms | `japan_mountains` with the great volcano |
`island_coast` tropical island, cliffs, sea all round. Without `terrain` the land is made up from `seed`. `snow: 1200` = white above 1200 m.
`strips: 4` takes the easiest first; or say which, home first, up to 6: `strips: ['airfield', 'lake_shore', { kind: 'snowfield', name: 'Kestrel' }]`.
Kinds: `airfield` trivial, 820 m | `meadow` easy | `lake_shore` fair | `gravel_bar` by a river, tricky | `ledge` on a
slope, 430 m, hard | `snowfield` on a glacier, hardest. Where a land has none in reach the nearest thing is graded; the hint says what ("dry wash").
Each strip is `{ kind, name, hint, position, length, width, route }`: `position` its middle, `route.at(20)` = `{ point, heading }` 20 m into the
strip, looking the way one lands. First leg 2.5 to 4 km, the others 3 to 6: two to four minutes for the autopilot; `spread: 2` doubles that
(0.8 to 3). One end is free above 3 degrees. All can be read from 1.5 km: a worn track, orange boards every
50 m (flags and spruce boughs in snow), threshold cloths, a landing T and a smoke pot that shows the wind; none of it is solid.
`lit: true` lights barrel fires along them (by itself when the game starts at night; `false`: never). A wind sock and fuel stand beside; home and airfields have huts.
```ts
land.height(x, z)   land.shore(x, z) /* m to water, < 0 on it */   land.trees(x, z) /* 0..1 */
land.cloud(p)   land.shower(p)       // 0..1 inside a cloud or a shower: for icing, bumps, blind flying
```
Clouds hang between the peaks and can be flown into; their number and height follow g.sky.weather, slowly: `g.sky.change('snow', 60)`.

```ts
g.place.countryside({ size: 300, lanes: [[[-150, 10], [150, -5]]], farm: true, wires: true });  // fields, hedges, barn, power line
g.place.desert({ kind: 'dunes' });      // or 'stony' with scrub, boulders and a dry river
g.place.shore({ size: 260 });           // sea to the south (+Z), dunes to the north
g.place.park({ size: 160, pond: true });
```
All four return `spots`, `paths`, `height(x, z)` and `clear(area)` like the forest. Spots: `lane_start lane_end farm crossing` |
`middle track_start track_end wadi` | `beach water dune path_start` | `middle gate pond`.

**Single trees** for gardens, streets and yards stand on whatever ground is there at the first step, together with any of the places:
```ts
g.place.trees({ at: [[12, -4], [15, 3]], kind: 'maple', height: [9, 13] });   // oak maple beech birch spruce fir bush hedge, or a list to mix
g.place.trees({ at: [{ at: [4, 0, -6], height: 1.4, kind: 'bush' }, [20, 8]], season: 'autumn', within: house, solid: false });
```
`[x, z]` is put on the ground, `[x, y, z]` taken as given; `within` measures in an object. Call it as often as you like before the first step: it stays one set.
Left out, `kind` is what grows there (mostly firs in the Pacific Northwest, spruce and birch in Alaska), `season` the date's: `summer` `late` (September) `autumn` `winter`.

**Backdrops** are photographed panoramas as far view and light, for small places that need a wide world: `g.sky.backdrop('view_park_autumn')`,
`{ heading: 90 }` turns it. See `./gecam find --kind backdrop`: airfield, suburb, park, field, forest, mountains, city, desert, beach, snow; day, dusk, night.
Put your own ground under the camera: the photograph starts where your ground ends.

Mistakes people make: calling two of these at once (their grounds overlap: use one, and a backdrop for the distance); a cabin on a path or in the
brook; a noon game in `kind: 'spruce'`, which is as dark as the real thing; expecting `woods.trees` to be filled inside build().
