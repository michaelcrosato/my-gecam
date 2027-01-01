# g.cam - the camera that records the game

The player sees only this recording. Exposure, focus, white balance, noise, smear and tape faults happen by themselves, late and
imperfect, as they did. You decide which machine it is, who holds it and what it points at.

**Machines** (`camera:` in game(), or `g.cam.use(id)` later): `vhs` soft shoulder camcorder, slow autofocus | `hi8` palm-size, sharper,
grainy at night, has night shot | `betacam` TV crew: clean, 14x zoom | `dashcam` fixed focus, blown highlights | `onboard` wide
lipstick camera in a car | `cctv` worn security tape | `film16` black-and-white film, 24 pictures a second | `film16color` documentary film (film needs light: 60 lux, a room by day or strong lamps; tape sees at 10. 24 pictures a second also feel slower under the hands: `camera: { ...MODELS.film16color, rate: 60 }`, with MODELS from 'gecam', where quick hands count).

**Faces are hidden**, as television did with people it had not asked: blocks follow every head by themselves, in insets and saved clips as well. `faces: 'soft'` in game() is the blurred oval of American networks
and police programmes, `'dot'` and `'bar'` are what they say; `g.cam.faces = 'soft'` changes it later. Creatures and masks are never hidden. Leave it so for the police, a chase, found footage, a crowd.
**Show them** where people would have agreed: `faces: 'shown'` for a report, an interview, a birthday. One among others: `g.people.add('ranger', { at, signed: true })` or `walt.signed = true`. Whoever is made from
photographs (`./gecam find --kind person` names them) holds up near, down to about a metre: for his face alone take a longer lens, `g.cam.zoom(2.6)`, and stay there. The others are better seen from farther away.

**Who holds it** (call one; call again to change)
```ts
g.cam.held('hand');                      // 'hand' 'shoulder' 'chest' 'head': carried by the player on foot; the two worn ones have a wide lens of their own, 70 degrees
g.cam.mount(car, 'driver');              // vehicle mounts: 'driver' 'dash' 'roof' 'bonnet' 'bumper' 'rear'
g.cam.views(car, ['driver', 'bumper', () => g.cam.helicopter(car)]);  // what the camera button steps through while driving or flying; starts with the first
g.cam.mount(boat, [0, 1.2, -2], { look: [15, -5], stiff: 0.8 });  // any object: point in its space, look = [right, up] degrees. It looks along -Z: people, props and most models have their front at +Z, so look: [180, 0]
g.cam.film(g.player.person, { style: 'cops' });  // a cameraman follows: 'cops' 'news' 'home' 'documentary' 'sports' 'sneak'
g.cam.film(dale, { style: 'news', side: 'front', distance: 3 });  // side: 'behind' 'front' 'any' (his choice: by day he likes the sun behind whom he films, and walks round when that one stops). Called again for the same person the same man walks there; inside cut() he is there at once
g.cam.film([dale, norm], { style: 'documentary' });      // two who talk: both faces in one picture, from the side, neither hiding the other; farther apart he looks past the first at the second: [dale, bigfoot], "he is right behind you"
g.cam.attend(gnome, { seconds: 3, shot: 'close' });     // "look at that!": whoever films turns to it, a moment late, and comes back; 'close' fills half the picture with it. He walks to where he sees it
g.cam.tripod([4, -2], dale);             // stands there, 1.5 m over the ground, and follows the target (or looks at a place); { height: 0.6 } is another height, three numbers are a point of the world, and on a thing that moves (a deck, a lift: g.cam.tripod(cart, dale)) it rides along. The zoom frames people: from 4 m, 1 shows all of them, 3 down to the belt, 8 the face
yield g.cam.along([[22, 82], [17, 85], [10, 90]], tent, { seconds: 12, height: 1.9 });  // somebody unseen walks there with the camera: another tape, an intruder's eyes, an opening shot. Over as well when another camera takes over
yield g.cam.along([[0, 1, 6], [2, 9, 16]], [[0, 1, 0], [0, 4, -30]], { seconds: 8, hold: 'crane' });   // a crane, a dolly, a cable: the lens glides from point to point, and what it looks at may glide too
g.cam.wall([3, 2.7, -4], [0, 0, 0], { pan: 40 });  // security camera, sweeping 40 degrees each way
const eye = g.cam.wall([3, -4], dale, { pan: 60, tilt: 20, steer: true });   // the player turns it himself, as he looks elsewhere, and finds it again as he left it; eye.right and eye.up, in degrees, may be read and set (where friends share a world each turns his own: read them in `update`, set them only in `show`)
g.cam.trackside(route, car, { every: 150 });       // men with cameras along any road, handing over: on the towers of a track, at the rail of an expressway, in its tunnels
g.cam.helicopter(car, { height: 90, distance: 140 });      // goes where it can see: along the road, or steeply above it between houses
g.cam.cut(() => g.cam.tripod([9, 3], dale));        // hard cut: always wrap a change of place or holder in this
```
The player can only be filmed with a body: `g.player.walk({ as: 'man_checked_shirt' })`, then `g.player.person`. On foot (controls 'walk') the stick or WASD then steers as seen in the picture,
up is away from the lens and stays that way of the world for as long as he pushes there, however the crew walks round him; he turns to what he uses by himself, and the right stick or mouse sends the cameraman round: the lens turns at once, his legs follow. All of it is there: do not steer by hand.

**Lens and extras**
```ts
g.cam.zoom(3);            // 1 is widest; the motor takes about a second per doubling. { snap: true } jumps
g.cam.focus(dale);        // metres, a target, or null for the machine's own autofocus
g.cam.exposure = 0.8;     // iris against the light meter, in stops: + burns out sky and sand, - keeps nights black; 0 = automatic; -4 to 4
g.cam.balance = 3200;     // white balance in kelvin: set for bulbs, so daylight turns blue; 5600 turns bulbs orange; null = automatic
g.cam.drop();             // lets go of it: falls, rolls onto its side, goes on recording (by itself when the player dies). g.cam.held('hand') picks it up
g.cam.capped = true;      // lens cap on: black and noise, the sound goes on
g.cam.lamp = true;        // small lamp on the camera; g.cam.lampObject.level dims it. With battery and light button: g.player.torch = { ..., at: 'camera' }, and then its `lm` (300) dims it: the level follows the battery
g.cam.nightShot = true;   // hi8: green infra-red picture, sees a few metres in total darkness
g.cam.shake(1);           // a knock: 1 is a hard hit, 3 a crash
g.cam.glitch(0.6, 0.5);   // tape trouble: strength 0..1, seconds
g.cam.stamp('camcorder'); // date and time in the picture: 'camcorder' 'dashcam' 'cctv' 'bodycam', or null
g.cam.stamp('dashcam', { corner: 'br', lines: () => [`${Math.round(car.kmh * 0.62)} MPH`] });
const second = g.cam.inset({ corner: 'bl' }); second.trackside(route, car);   // picture in the corner, also mount tripod wall film helicopter; second.on = false hides it (switched on, it comes up when its light meter has seen the place, a tenth of a second later), second.mirrored = true makes a mirror of it
g.cam.shot(dale).score         // 0..1: how good the picture of him is (also kind 'close' 'medium' 'wide' 'far', seen, x, y, size, face, steady, light): for games in which filming counts
g.cam.inFrame(dale)            // { x, y, size } of his head in the picture, of the middle of a thing, or of a place [x, z]; null when out of frame or behind something (not behind the window of a car; { seen: false }: walls do not count either)
g.cam.maySee(dale)             // could anybody see any of him, or a thing, or a place, in the widest or the highest window there is, or in the second picture? Before somebody comes from nowhere or is gone: yield () => !g.cam.maySee(dale). Not dale.position: those are his feet, and he shows over every hedge
g.cam.onScreen(dale)           // the same as inFrame, as this player's window shows it, for a mark or a name you draw beside him
```
Players have windows of every shape; the picture fills them all, a wide one sees more to the sides, a phone held upright more above and below. **Rules ask `inFrame` and `shot`**: those mean a
4:3 picture in every window, so a run is the same for everybody. **Whatever happens behind the player's back asks `maySee`**: who is out of the 4:3 picture still stands in full view at the side of
a wide window. That one is the same for everybody too. `onScreen` is only for what you draw. Look at your game with `--size 2100x900` and `--size 390x844` as well.
**A cinema-wide window cuts some of the 4:3 picture off above and below, a phone held upright a quarter at the sides**, so that people stay large. Where all of it has to be there, a board, a cockpit, a picture that is judged: `g.cam.whole = true`.
Long lenses in the sun see hot air: far things swim and far roads mirror the sky. It comes by itself from sun, weather and season (`g.sky.heat = 0..1` sets it).
Television: `g.run(function* () { while (true) { g.cam.cut(() => g.cam.trackside(track.route, car)); yield 24; g.cam.cut(() => g.cam.mount(car, 'driver')); yield 9; g.cam.cut(() => g.cam.helicopter(car)); yield 9; } })`.

Mistakes people make: moving `g.engine.eye` by hand (a holder overwrites it: write your own with `g.cam.holder = { step(dt, eye) {...}, hit() {}, shake: 1, handling: 0 }`);
changing place without `cut`, which smears one frame; using `mount` names on something that is not a vehicle.
