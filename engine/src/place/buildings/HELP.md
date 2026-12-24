# g.place - rooms, houses, streets, shops

One call builds the place, furnishes it, lights it for the hour of the day and gives doors that work. All of them take
`at` (default [0, 0]), `facing` (where the front looks, default 180), `seed: 'any word'` for another version, and `state`:
`tidy` `lived_in` (default) `squalid` `abandoned` `christmas` `birthday`.

```ts
const home = g.place.house({ at: [0, 0], facing: 180, state: 'birthday' });   // American family house about 1990: two storeys or
    // kind: 'ranch'; garden, garage, street, neighbours. garden: false, street: false, cars: 0 leave them out
const raid = g.place.rowhouse({ at: [0, 0], locked: true });   // run-down Baltimore row house, 1996: street, two storeys, yard, alley
const ruin = g.place.cabin({ at: [-20, -52], facing: 20 });    // rotting two-storey house in the woods, stands on any ground
g.place.shop({ name: 'FOOD MART' });  g.place.diner();  g.place.office();  g.place.warehouse();  g.place.gardenCentre();
g.place.street({ kind: 'main', at: [0, 0], facing: 90, length: 130, open: ['diner', 'shop'] });  // kinds: main rowhouses suburb tokyo desert
g.place.town({ facing: 90, places: ['diner', 'garden_centre', 'church', 'gas_station'] });       // main street, woods where the road ends
g.place.desertTown({ length: 120 });
```

**Your own rooms** from a drawing, one letter per square metre, front at the bottom:
```ts
const flat = g.place.rooms({
  plan: [`LLLLLKKK          // one text per storey, ground floor first
          LLLLLKKK
          LLLLHHHH          // ^ v < > are stairs going up that way, 3 letters or more in a row
          LLLLH^^H
          LLLLH^^H
          LLLLH^^H`, `...`],
  rooms: { b: { type: 'bedroom', name: 'girls', state: 'tidy', wall: 'wallpaper_roses' }, X: 'closet' },  // other letters, or changes
  doors: [['living', 'outside', { locked: true }], ['kitchen', 'girls', { open: 1 }]],   // besides those it makes by itself
  state: 'lived_in', clutter: 0.8, lights: 'some', height: 2.45, outside: 'brick',        // brick siding stucco concrete none
});
```
Letters: L living, D dining, K kitchen, B bedroom, C child, W bathroom, H hallway, U laundry, M basement, A attic, G garage,
T workshop, O office, S shop, R storage, X closet, E empty; a blank or . is outdoors. Instead of a drawing:
`rooms: [{ type: 'living', name: 'den', at: [0, 0], size: [5, 4], level: 0 }, ...]` (corner with the smallest x and z).

**What you get back**
```ts
home.spots.living            // a free place to stand in every room, by its name: living, kitchen, bedroom, bedroom2, landing, ...
home.spots.door              // in front of the front door. Also bed, table, counter, garden, yard, street, alley, porch, <room>_corner
home.rooms.kitchen.light(false)      // switches; .lamps are the lamps, .min .max its corners, .contains(p)
home.roomAt(g.player.position)       // 'kitchen', or null outdoors
home.lights(false);                  // the whole house
const d = home.door('living', 'kitchen');   // without names: the front door; 'outside' is a room too
d.open(1.2); d.close(); d.toggle();  // seconds; can be waited for: yield d.open(3)
d.locked = true; d.knock(); d.kick(); d.strength = 0;   // kick() returns true when it bursts open; strength 0 cannot be forced
d.isOpen  d.angle  d.position  d.sides[0]               // sides: a step away on each side of it
```
The player opens doors, kicks in locked ones and uses light switches by `interact`, with the prompts already there. People open
doors on their way (`goTo` leads through them, and up stairs); locked ones stop them.

`lights`: 'some' (default) lights the rooms somebody would be in, 'on' all, 'off' none. By day light comes through the windows.
Rooms one cannot see cost nothing. A street returns `path`, the middle of the road from end to end, and `houses.diner` and so on.

Mistakes people make: two buildings in one place (houses reach 40 m with their street: `street: false` for the second);
adding a floor under a house (it brings its own); looking for a room called 'bedroom' in a shop (`Object.keys(x.rooms)`).

Furniture one by one: `./gecam find sofa`, `./gecam find --kind material wallpaper`, `./gecam look sofa_floral`.
