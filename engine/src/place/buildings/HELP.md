# g.place - rooms, houses, streets, shops

One call builds the place, furnishes it, lights it for the hour of the day and gives doors that work. All take `at` (default
[0, 0]), `facing` (where the front looks, default 180; for streets the heading along them, default 0), a `seed`, and buildings a
`state`: `tidy` `lived_in` (default; a rowhouse is `squalid` and a cabin `abandoned` unless you say otherwise) `squalid` `abandoned` `christmas` `birthday`.
`seed: 'maple street'`: a word (or number) gives one house, the same rooms, furniture and wallpaper in every run, by day and by
night; without it every run of a game with new seeds is another house. The houses of a street are fixed if the street is.
Write a street's `kind` and a home's `state` as plain words in your source: the packed game then holds what that kind may need and no
more (game.html with a suburb 12 MB, with a street whose kind cannot be told 30).

`trees: false`: none on its ground, `trees: 3`: so many (house, rowhouse, cabin, shops, street, town); the woods in the distance stay.

```ts
const home = g.place.house({ at: [0, 0], facing: 180, state: 'birthday' });   // American family house about 1990; kind: 'ranch';
    // with garden, garage, street, neighbours. garden: false, street: false, cars: 0 leave them out
const raid = g.place.rowhouse({ at: [0, 0], locked: true });   // run-down Baltimore row house, 1996: street, two storeys, yard, alley
const ruin = g.place.cabin({ at: [-20, -52], facing: 20 });    // rotting two-storey house in the woods, stands on any ground, whatever height you give
g.place.shop({ name: 'FOOD MART' });  g.place.diner();  g.place.office();  g.place.warehouse();
g.place.gardenCentre({ lawn: '#c88a60' });   // `lawn` tints the green meadow round shop, diner and garden centre: this one dry as in autumn. `cars: false`: none parked before the garden centre; `inside: false`: its rooms are empty; `clutter: 0`: no carts, benches and gnomes before the door. For games that stay behind it (a page 3 MB smaller)
```
**Streets** return `path` (places along the middle, end to end, for `g.vehicles.follow`; no route: their traffic comes with `life`), `houses`, `lanes`, `cover`, `spots.start .middle .end .pavement`:
```ts
g.place.street({ kind: 'main', facing: 90, length: 130, open: ['diner', 'shop', 'office'], life: 0.7 });  // houses.diner, houses.shop ...
g.place.street({ kind: 'rowhouses', enter: 2 });   // main rowhouses suburb tokyo desert; enter: that many real houses among the
    // fronts (houses.house1 ...; on a main street up to three: its shop, diner and office); life 0 deserted .. 1 busy (0.5): parked cars, walkers, a car now and then; cars: how many parked
g.place.town({ facing: 90, places: ['diner', 'garden_centre', 'church', 'gas_station'] });   // main street, woods where the road ends
const t = g.place.desertTown({ length: 120, crossroads: true, houses: 3 });   // for a fight: house1 has two storeys and stands at the crossroads
t.houses.house1.windows.filter((w) => w.open && w.level === 1)   // no glass: { at, facing, room, level, name, veil }; also spots.window1 ...
    // veil: what hangs before it, drawn but not solid: { net, cloth: [[from, to, low, high]] } curtains, blinds, boards
t.cover[0]      // { at, facing, behind: 'wall' 'wreck' 'stall' 'sandbags' 'rubble' 'barrier' 'corner', high }   high hides who stands
t.lanes         // [street across, back lane, back lane], points from end to end; yards open onto the lanes: spots.gate, .yard, .roof, .roof_front
```
**Your own rooms** from a drawing, one letter per square metre, front at the bottom:
```ts
const flat = g.place.rooms({
  plan: [`LLLLLKKK          // one text per storey, ground floor first
          LLLLHHHH          // ^ v < > are stairs going up that way, 3 letters or more in a row
          LLLLH^^H
          LLLLH^^H
          LLLLH^^H`, `...`],
  rooms: { b: { type: 'bedroom', name: 'girls', state: 'tidy', wall: 'wallpaper_roses' }, X: 'closet' },  // other letters, or changes
  doors: [['living', 'outside', { locked: true }], ['kitchen', 'girls', { open: 1 }]],   // besides those it makes by itself
  clutter: 0.8, lights: 'some', height: 2.45, outside: 'brick',        // brick siding stucco concrete none
});
```
Letters: L living, D dining, K kitchen, B bedroom, C child, W bathroom, H hallway, U laundry, M basement, A attic, G garage,
T workshop, O office, S shop, R storage, X closet, E empty; a blank or . is outdoors (not the indentation of your code, nor what stands behind //). Instead of a drawing:
`rooms: [{ type: 'living', name: 'den', at: [0, 0], size: [5, 4], level: 0 }, ...]` (corner with the smallest x and z).

**What you get back**
```ts
g.player.walk({ at: home.spots.kitchen, facing: home.views.kitchen });   // every room by name, and the heading with most to see
home.spots.door  .entry      // outside the front door, looking at it; just inside, looking in. All with their coordinates: ./gecam look house
home.rooms.kitchen.light(false)      // switches; .lamps are the lamps, .min .max its corners, .contains(p)
const free = home.rooms.den.wall('file_cabinet_grey', { front: 0.6 });   // where it can still stand with its back to a wall, so much free floor before it: { at, facing }, or null
if (free) g.props.opens('file_cabinet_grey', free);                          // wall(1.1, 0.5): for something 1.1 m wide and 0.5 m deep; .free(3): free places on its floor
for (const o of home.opens) if (o.room === 'kitchen') g.props.add('key_ring', { on: o.part().inside!, at: [0, 0.01, 0] });   // built with `opens: true`: fridge, cooker, wardrobes, desks, drawers open (`help world`)
home.roomAt(g.player.position)       // 'kitchen', or null outdoors; in a doorway the nearer room
home.lights(false);                  // the whole house
home.power = false;                  // a power cut: lamps, television, the hum of the fridge die, no switch is offered; true: all as it was
const d = home.door('kitchen', 'outside');   // without names: the front door; 'outside' is a room too
d.open(1.2); d.close(); d.toggle(); d.knock();   // seconds; can be waited for: yield d.open(3)
d.locked = true; d.locked = false;   // an open one shuts first
d.strength = 3; d.strength = 'never';                   // so many kicks burst it, `d.kick()` then returns true; never: the prompt says "Locked"
d.isOpen  d.angle  d.position  d.sides[0]               // sides: a step away on each side of it
home.garage!.open(4);  home.garage!.close();            // the garage door of a house; `garage: true` in the options: the player may work it, too
const c = home.closets[0];           // { door, at, facing, room, front }: bedrooms of house, rowhouse and cabin have one; letter X in your own plans
const p = g.people.add('man_checked_shirt', { at: c.at, facing: c.facing });   // nobody sees him until c.door opens
p.goTo(c.front);   // comes out: `front` is free floor before the door, which opens by itself
home.hides      // [{ kind, at, facing, room, low, door }]: 'closet' 'behind the door' 'beside the door' 'under the stairs'
                // 'behind the sofa' 'behind the bed'; low: only while crouching; facing: towards whoever comes in. Depends on the seed, and
                // on the doors: only places the player can get to now, not what lies behind a locked door he cannot force
```
**Where everything lies**: `./gecam look cabin --seed maple` shows the plan as text and picture: rooms with their sizes, spots with their
coordinates, doors, closets, what comes with it; `--at -12,-60 --facing 20` as in your game, `--set state=squalid,kind=ranch` for other options,
`./gecam look games/mine` for all houses of a game. These every house of a style has, whatever the seed (rooms; other spots; closets):
```text
house         hallway living dining kitchen bathroom bedroom child garage; door entry garden yard street drive window1-7; bedroom child
  colonial    den landing bathroom2 bedroom2 study; window8-19; bedroom2
  ranch       laundry closet; ; hallway
rowhouse      living stairs dining kitchen landing bedroom child bedroom2 bathroom; door entry pavement street yard alley window1-6; bedroom child
cabin         hallway living kitchen dining landing bedroom child; door entry porch clearing corner window1-12; bedroom child
shop          shop store_room bathroom; door entry outside window1-2
diner         diner kitchen bathroom store_room; door entry outside booth counter keeper window1-6
office        office corridor reception director meeting archive bathroom; door entry outside window1-10
warehouse     hall office washroom; door entry outside dock aisle behind_racks window1-6
gardenCentre  shop greenhouse store_room office; door entry yard parking plants counter window1-21
```
Every room is a spot as well. `bed`, `table`, a shop's `counter` and `keeper` are missing in abandoned ones, `child_bed` in others, too. A window
has its number for good: window3 is the same one in every cabin. A street has `start` `middle` `end` `pavement` and one spot before each of its
`houses`, a town `edge` `woods` and one for each of its `places` besides; houses of a desert town `living` `kitchen` `door` `entry` `yard` `gate`
`street` `roof` `roof_front`. Any other name is an error that says what there is; `'bed' in home.spots` asks.

A shut door hides whoever is behind it (`g.world.sees`), a glass one, too. `rooms.x.at` can be reached from every door of the room
and has the most free floor round it that the room offers. Halls and landings leave a metre free, enough for two to pass.
An open door gives way to whoever walks against it; who comes from behind its leaf is led round the edge if there is room, so that it does not fall shut before him. People open those their way leads through, and leave the others shut.
The player opens doors, kicks in locked ones and uses light switches by `interact`; the prompts are there already. `goTo` and
`pad.walkTo` lead through doors, up stairs and round furniture; a way ends in front of a locked door, and goes on once it is open.
`lights`: 'some' (default) the rooms somebody would be in, 'on' all, 'off' none. Rooms one cannot see are not drawn.

**Next scene:** `g.world.remove(home.object)` takes a building away with its doors, lamps, lawns and ways, for good; a street with its `houses`, too, and with the parked cars (not one that somebody has taken), walkers and traffic it has brought.

Mistakes people make: two buildings in one place (houses reach 40 m with their street: `street: false` for the second);
a floor under a house (it brings its own); `facing` of a street is along it, not across; guessing where a room lies
(`./gecam look`). Furniture one by one: `./gecam find sofa`, `./gecam find --kind material wallpaper`, `./gecam look sofa_brown`.
