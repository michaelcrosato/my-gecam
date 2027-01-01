# g.place: forest, wilderness, countryside, desert, shore, park, trees - and backdrops (open sea with boats on it: `gecam help boats`)

One call makes the whole place: ground, plants, collision, wind, seasons. The game's `date` decides leaves and snow line, `weather`
decides fog and falling snow. North is -Z. Round [0, 0]. `seed: 7` is one place for ever; a `forest` without it follows the run.
Places join, in any order: nature levels its land at a yard and keeps its trees out, and a road (`countryRoad({ along, land: false })`) takes only
its own width of a wood. A cabin looks best when the wood is there first: then leaves lie up to its walls.

**The world ends where one sees why.** Outside of `size` a wood closes to a thicket after 26 m, a park has railings (19 m), fields a fence with shut
gates (95 m), the desert range wire (185 m), dunes a paling (56 m), and the sea gets too deep to wade. Nobody gets farther on foot; a road leads on.
`woods.toEnd(p)` = metres left to there; `woods.contains(p)` = inside `size`, the part meant for the game.
**Next scene:** `g.world.remove(woods.object)` takes a place away with all that belongs to it; `woods.object.visible = false` hides it (trunks stay solid).

```ts
const woods = g.place.forest({ size: 150, paths: [[[0, 45], [6, 5], [-20, -45]]], clearings: [{ at: [-20, -45], radius: 9 }] });
g.place.forest({ kind: 'spruce', stream: true, paths: 2, clearings: 1, hills: 0.8, mist: 0.6 });   // numbers: it makes them up
```
`kind`: `autumn` `summer` `bare` (left out, the date chooses), `pine` `spruce` `birch` `rain`. `size` 20..600 m: the part for the game. `density` 0.5 open ..
1.5 hard to pass. 0..1: `hills`, `mist` (left out: thin at night, a lamp reaches 15 m), `snow` (1 if it snows). `undergrowth` 0..2. `stream`: true or points.

```ts
woods.spots.path_start  .path_middle  .path_end  .clearing  .clearing2  .stream  .deep     // Vector3, on the ground
woods.trees             // { position, radius }[]: trunks to hide behind (filled on the first step)
woods.paths[0]  woods.height(x, z)    // the path as walked, a point every half metre; height of the ground
woods.clear({ round: [10, 4], radius: 6 });   // keep a place free of plants (in build() only)
woods.scare([12, -8]);  // birds go up; also happens by itself when somebody runs
woods.wild = 0;         // else undergrowth answers every body: bends, rustles (heard in the dark, too), holds the player to 0.7, slaps the lens of whoever runs
```
Plants are set on the first step and leave room for everything build() has added: cabins, cars, props, people, the player. Trunks, logs and
stones are solid, leaves are not. Night needs a lamp: `g.player.torch.on = true` or `g.cam.lamp = true`.

```ts
const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), [home, ...stops] = land.strips;
g.vehicles.add('bush_plane', { at: home });   // stands ready to take off there; any point of a strip: home.route.at(20) = { point, heading }
g.ui.goal(`${stops[0].name}, ${stops[0].hint}`);   // "Barrier Bar, gravel bar, uphill, 3 miles north-west"
```
Real country, 30 to 50 km across, and solid mountains as far as one sees beyond: `alaska_valley` lake, glaciers, spruce | `alps` lakes, meadows, high
peaks | `desert_basin` salt flat, bare ranges | `forest_hills` Appalachian woods and farms | `japan_mountains` with the great volcano | `island_coast`
tropical island, cliffs, sea all round. Without `terrain` the land is made up from `seed`; real country keeps its strips whatever the seed. `snow: 1200` = white above 1200 m.
`strips: 4` takes the easiest first; or say which, home first, up to 6: `strips: ['airfield', 'lake_shore', { kind: 'snowfield', name: 'Kestrel' }]`.
Kinds: `airfield` trivial, 820 m | `meadow` easy | `lake_shore` fair | `gravel_bar` by a river, tricky | `ledge` on a slope, 430 m, hard |
`snowfield` on a glacier, hardest. Where a land has none in reach the nearest thing is graded: `strip.natural`
is false, and the hint says what it is ("old lake bed", without a lake; "dry wash"): read it before you write the story, or give a wider `spread`.
Each strip is `{ kind, name, hint, natural, position, length, width, route }`: `position` its middle, `route.at(20)` = `{ point, heading }` 20 m into the
strip, looking the way one lands. First leg 2.5 to 4 km, the others 3 to 6, times `spread` (0.8 to 3; with 0.8: 2 to 3.2, then 2.4 to 4.8;
each value chooses other places):
two to four minutes for the autopilot at 1. One end is free above 3 degrees. Read from 1.5 km: worn track, orange boards every 50 m (in snow on posts, with firs between them), threshold
cloths, a landing T, a smoke pot for the wind; none solid. `lit: true`: barrel fires, seen from 3 km (by itself at night; `false`: never); `strip.lit = true`: later.
`land.height(x, z)`, `land.shore(x, z)` in metres to water (< 0 on it; the first 40 m beside it are bare gravel, also from the air), `land.trees(x, z)` 0..1. Clouds hang between the peaks and can be flown into; they
follow g.sky.weather, slowly: `g.sky.change('snow', 60)`. `land.cloud(p)`, `land.shower(p)`: 0..1 inside one, for icing, bumps, blind flying.

```ts
g.place.countryside({ size: 300, lanes: [[[-150, 10], [150, -5]]], farm: true, wires: true });  // fields, hedges, barn, power line
g.place.desert({ kind: 'dunes' });      // or 'stony' with scrub, boulders and a dry river
g.place.shore({ size: 260 });           // sea to the south (+Z), dunes to the north; one looks at it, boats and swimmers want g.place.sea()
g.place.park({ size: 160, pond: true });
```
All four return `spots`, `paths`, `height`, `clear`, `toEnd` and `wild` like the forest. Spots: `lane_start lane_end farm crossing` |
`middle track_start track_end wadi` | `beach water dune path_start` | `middle gate pond`.

**Single trees** for gardens, streets and yards stand on whatever ground is there at the first step, together with any of the places:
```ts
g.place.trees({ at: [[12, -4], [15, 3]], kind: 'maple', height: [9, 13] });   // oak maple beech birch spruce fir bush hedge, or a list to mix
g.place.trees({ at: [{ at: [4, 0, -6], height: 1.4, kind: 'bush' }, [20, 8]], season: 'autumn', within: house, solid: false });
```
`clear: 2.8` (for all, or for one in the list) keeps the leaves above people's heads: in a yard they hang into the lens otherwise. `[x, z]` is put on the ground, `[x, y, z]` taken as given; `within` measures in a house or an object, and the trees go when it goes. Left out, `kind` is
what grows there (mostly firs in the Pacific Northwest, spruce and birch in Alaska), `season` the date's: `summer` `late` (September) `autumn` `winter`.

**Backdrops** are photographed panoramas as far view and light, for small places that need a wide world: `g.sky.backdrop('view_park_autumn', { heading: 90 })`.
All of them: `./gecam find --kind backdrop`. Put your own ground under the camera: the photograph starts where it ends, and nobody walks beyond.

Mistakes people make: calling two of these at once (their grounds overlap: use one, and a backdrop for the distance); a cabin on a path or in the
brook; a noon game in `kind: 'spruce'`, which is as dark as the real thing; expecting `woods.trees` to be filled inside build().
