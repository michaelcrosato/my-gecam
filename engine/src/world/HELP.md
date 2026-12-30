# g.world and g.props - solid things, rays, models

```ts
g.world.add(mesh, { at: [3, -2], facing: 90, surface: 'wood' });   // any three.js object: lit, filmed, solid; its +Z side is the front
g.world.add(door, { moves: true });          // something you move yourself: stays solid where it is now
g.world.add(ivy, { solid: false });          // decoration
g.world.remove(mesh);                        // for good, also a whole place: g.world.remove(house.object) takes its doors, lamps and ways along
g.world.ground(x, z).y                       // floor height; ground(x, z, 5) looks down from 5 m, for upper storeys
g.world.ray(from, direction, 60)             // first hit: { point, normal, distance, surface, object, person, vehicle } or null; a fourth { ignore: [me], people: false, vehicles: false } leaves out
g.world.sees(a, b)                           // true when nothing solid is between two points
g.world.path(from, to)                       // corners of a walk round obstacles
g.world.tumble(crate, { mass: 8, velocity: new THREE.Vector3(2, 1, 0) });  // falls, bounces, rolls, comes to rest: `yield` it to wait for that
g.world.near(point, 3)                       // [{ object, distance }]: what is solid within 3 m, by the box round it, nearest first
```
Surfaces: asphalt concrete gravel dirt grass leaves mud sand snow ice wood carpet tile metal water glass cloth flesh. They decide
footsteps, bullet marks, tyre grip, dust, and what lies on the ground within ten metres of the lens: blades, stones, leaves, twigs, crumbs and weeds where two
kinds meet. That comes by itself on every level mesh under the open sky that says what it is (`surface`, or `material.userData.ground`) and stands still, in
its own colours, also on one that is laid later; what is taken away takes along what lay on it. A sheet that is not solid says it, too:
`g.world.add(patch, { at: [16, 0.03, -18], solid: false, surface: 'mud' })`. `mesh.userData.sown = true`: nothing there, please.

```ts
g.props.add('sofa_brown', { at: [2, -3], facing: 180 });            // ids: ./gecam find sofa   /  look sofa_brown
g.props.add('mug', { on: table, at: [0.2, 0.74, 0] });              // `on`: at is in the table's own space
g.props.scatter(['log_seat', 'stone_cairn'], { area: { round: [0, 0], radius: 40 }, every: 6, avoid: [{ along: path, width: 3 }] });
g.props.picture('flat_posters', { at: [1, 1.6, -3.9], facing: 180, width: 1.2 });   // photographed flat; signs and windows glow at night
g.props.picture('flat_rug_red', { at: [0, 0], facing: 0, lying: true });
const m = g.props.material('brick_red'); new THREE.Mesh(geometry, m)  // uv 0..1 = one repeat; m.userData.metres says how big that is
```
Areas: `{ round: [x, z], radius }`, `{ from: [x, z], to: [x, z] }`, `{ along: [[x, z], ...], width }`.
Small models (under 35 cm) are not solid unless you say `solid: 'mesh'`. Lamps of models and pictures that glow are lit for the hour at which you add them: say `lit: true` if the night comes later.

## Furniture that opens
```ts
const fridge = g.props.opens('fridge', { at: [2, -3], facing: 180 });       // a real inside, a lamp, food; sounds, and a prompt for the player (prompt: false: none)
fridge.open(1.2); fridge.part('freezer').open(1, 0.4); fridge.close();     // seconds, how far (0..1); `yield` one to wait for it
fridge.part('door').locked = true;                                         // whoever tries hears it rattle
joe.act('look_in_fridge', { on: fridge }); joe.hold(fridge.things.milk);   // people do it with their hands; `things`: what lies loose in it
g.props.add('hammer', { on: fridge.part('door').inside!, at: [0, 0, 0] }); // `inside`: the floor behind a door or in a drawer, `room`: how large
```
Built: fridge (door, freezer), wall_cupboard and base_cupboard (left, right, drawer), kitchen_drawers (drawer .. drawer4), sash_window (sash) and curtains (left, right) for a
wall opening (`width`, `height`), tool_chest (drawer .. drawer5, lid), letter_box (flap) for a door, fuse_box (door, switch), stage_door (door; `width`, `height`). From the
library, with the same call: fridge_white fridge_80s fridge_retro freezer_chest electric_stove microwave_80s washing_machine chest_of_drawers dresser_dark nightstand_brown
wardrobe_old desk_wood_old file_cabinet_grey locker_metal trunk_old mailbox_us (flap, flag) dumpster_green wheelie_bin bin_pedal; `g.props.add` of these is the plain model.
Everyday names work too: oven, stove, desk, closet, window. Also: `open: 0.5` at the start, `locked`, `empty`, `age` 0..1, `color`. Let go of, a fridge is drawn shut by its
seal, a lid falls, a drawer stays. A part is where it is: solid, and `fridge.part('door').amount = 0.3` puts it there.

## Things for hands
`joe.hold('umbrella')`, for the player's own hands `g.weapons.give('umbrella')`: more than two hundred things say how they are held, and hands close round them: tools, brooms, cups and
bottles, food, paper, telephone, cameras, balls, instruments, sticks, bags, boxes, costumes (`./gecam find hammer`; everyday names lead there: spade, glass, book, phone, key). Nobody holds
them: they lie or stand as somebody has left them; `tilt: 12` leans a broom on the wall, `tilt: 90` lays it down. `g.props.add('protest_sign', { at: [2, -3], words: 'MORE DUCKS' })`: painted by hand.
Some do something: `o.userData.work(amount, what)` with `o = joe.holding()!` or what `g.props.add` gave, 0..1, in every step if you like; `o.userData.works` names it. Umbrella, carton and
clapperboard `open`; bottles, kettles, watering_can `pour`; glasses `fill`; nail_board and screw_board `drive`; log_split `split`; plank `cut`; lighter `burn`; birthday_cake `out`; tent_peg `drive`;
puppet `dance`; stills_camera `flash`; car_jack `raise`; telephone: `o.userData.receiver` may be held, its cord follows. `o.getObjectByName('tip')`: where it works.
