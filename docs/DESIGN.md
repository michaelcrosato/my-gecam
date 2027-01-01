# How the engine is built

For whoever changes the engine. Agents who make games read only `GUIDE.md`.

## The idea

A game describes a **world**, **who is in it** and **what happens**. A **camera that exists in that world** films it, and the
player only ever sees the recording. Nothing is drawn "in the style of" old footage: light is traced, a lens bends and scatters
it, a sensor counts it, electronics adjust to it late, tape or film damages it, and a body or a mount shakes the lot.

Three rules decide arguments:

1. **Truth goes in, footage comes out.** Worlds are described in real units (metres, lux, kelvin, km/h, dB). How that looks is the
   camera's business. If a picture looks wrong, fix the light, the lens or the material, never the picture.
2. **The default is the good version.** One line gives a believable result; options only change it. A game written by an agent who
   read nothing but the guide must look right.
3. **A mistake explains itself.** Every public call checks its input and throws a `GecamError`: what was wrong, and what to type instead.

## What a game is

One file, `games/<name>/game.ts`:

```ts
import { game } from 'gecam';

export default game({
  title: 'THE HOLLOW',
  subtitle: 'Tape 4 of 6',
  seed: 7,
  camera: 'hi8',                      // which machine records it
  date: '1994-10-21 23:48',           // clock on the tape, and where the sun and moon are
  controls: 'walk',                   // genre bindings: walk, shooter, drive, fly, camera; 'none' for a scene that is only watched
  words: { brief: 'A wood at night, and a ranger who knows more than he says. Quiet, no jokes.', names: [] },   // for whoever translates it one day
  build(g) {                          // make the world; whatever you return is your state, typed
    const woods = g.place.forest({ size: 160 });
    const ranger = g.people.add('ranger', { at: [4, -12] });
    return { woods, ranger };
  },
  update(g, s, dt) {},                // rules, 60 times a second
  autopilot(g, s, pad) {},            // plays the game: title screen, tests and `gecam play` all use it
});
```

`./gecam build` turns it into one HTML file. What goes in is what the game **may need**, not only what one run used (`tools/lib/more.mjs`, `library.mjs`):

- library ids that stand as plain strings in the source, with what they need themselves. The source is the game's folder, every module it takes in from elsewhere and every table in a JSON file (`madeOf` in `library.mjs`): whatever asks what a game needs, says or has changed asks there;
- what a whole run of the autopilot used, and a moment from each checkpoint it came by;
- the kit of every place that has no `seed` of its own (it is another place in another run); a place with a seed gives only what it used, and one
  that no test run came by its kit, as far as the engine says which it has made (`seeded` in the survey). The engine says only name and seed: when the source
  has one seed with different options, it counts as not seen.
  Streets have a kit for every kind (`place:street:suburb`) and a smaller one without houses to enter (`place:street:suburb:fronts`); homes have one for abandoned
  ones and one without garden or street (`engine/src/place/buildings/kits.ts`). The test run notes which it was, and `kitsFor` adds what the other calls in the source
  name, because a player goes where the autopilot did not. If a call works its kind out, every kind counts that stands in the source as a word; what cannot be told
  takes the whole kit;
- noises nobody can plan: ground nobody walked on, falls, weather that turns (`mayHappen`).

Engine parts the game neither names nor touches are left out (`bundle.mjs`); those that others reach for by themselves always stay. `./gecam test`
then plays the packed file itself with the seeds of its title screen, so a missing piece shows there and not at a player's.
What nobody can come to stays out: steps for ground that a world which is the same in every run does not have, drivers, tyres and sirens of cars that only stand there, a camcorder for ghosts where
nobody films. The test runs say what was used and the source what could be (`mayHappen`, `unmanned` in `tools/lib/library.mjs`). `peopleDetail` joins neighbouring blobs of people
(`fewer` in `people/levels.ts`).

## How a game starts

| Stage | What happens | What the bar goes by |
|---|---|---|
| tape | The page is read, in pieces of 3 MB. Its code comes first and starts while the rest is still on its way | bytes |
| things | Everything in the file is unpacked, while the graphics card is being opened | how many of how many |
| place | The game's `build` and the first step | the time it took on the last visit, or in the packer's test run |
| camera | Shaders for what the first picture shows | the same |
| picture | The first three pictures; then the title | the same |

All of this waits for one thread, the page's own. So everything that needs no page goes to helpers beside it (`core/aside.ts`), and the rest comes in slices, between which the page can draw,
hear and answer. Who adds something that takes long should know:

- A *kit* is one function that uses nothing from outside and gives back functions; its text is what the helpers are made of. So they come out of the page itself, also from a file on disk
  and inside a frame of another site. Where no helpers are allowed the same work is done on the page's thread, in slices. There is one for ray trees and bodies, pictures, people's shapes, fur,
  recordings, countries and the grime of roads.
- A whole module can be a kit as well, if nothing of three.js is in it: put an empty `x.text.ts` beside `x.ts`, and the packer writes into it what the helpers need (`asideModule`). People made
  of blobs are unpacked that way (`people/unpack.ts`), and the trees of a wood get their leaves (`place/nature/looks.ts`).
- Whoever asks a helper says how long it takes and whose turn it is: 0 somebody waits for it, 1 it takes long and lets everything short pass, 2 nobody misses it yet, as pictures before the first
  one is taken. Work of the second kind takes a breath (`breathe`) between its parts.
- Trees are asked for as soon as a shape comes into the world (`engine.expect`) and taken when somebody needs them; what has not come by then is made on the spot, so nothing ever fails for it.
- A helper that never says hello, or says nothing more with work in hand, is sent home, and the others do what it had. Only the time counts in which the page is awake itself: phones stop it.
- **One world at a time.** Whoever calls `Session.begin` while another world is being made, as the player does who presses Play while the title makes its next scene, stops that one where it next waits
  for something. From then on it touches nothing and counts for nothing, and whoever had begun it hears `false`. So everything in a start that waits, waits with `orOff(promise, off)` or asks `off`
  right behind (`core/aside.ts`): what comes after an `await` may stand in somebody else's world.
- Shaders are built before the first picture for all there is, seen or not, hidden people included (`Engine.warmUp`). Whatever comes into a world that runs already is met right after the next
  picture (`Engine.welcome`): behind the lens, in the next room or hidden, it is made ready beside the game, and nobody waits when it is seen. What is new and has to be seen at once is the one
  case left; whoever has a stand-in for it, as the simple model of a car, shows that until `engine.expect(object)` is done. A creature has none, and it costs more than its shaders: all that the page sends to the
  card meanwhile waits for them, a third of a second for the four of the ape. A show that cuts to one lets a hidden double go ahead (`Director.doubles` in BACKLOT, with `people.apart`).
  The stand-in itself has to be there: every kind of car in a world has its simple model from the start, and the full models of those a game has placed itself are made beside the first seconds. What is closer
  than 120 m and has neither is built on the spot. Tools that step by hand wait for `engine.idle()` after a picture, or theirs would show what a player never sees.
- A card without room refuses single things and goes on. While the first world is made every such refusal counts, for nobody can tell what would be missing: the card gets everything back and the
  world is made once more on another engine, with as little light as on a phone (`Session.lighter`; that needs about 100 MB less). If that is refused too, the page says who fills the card, and a round
  hears `fail()`. Later on the pictures decide (`Engine.onBlind`): three in a row that could not be drawn end the game, one thing that is missing does not.
- Things may be handed over before their pictures are there (`Assets.owe`). A world can be built from them; whoever needs the pixels themselves asks `pictured(texture)`.
- What a part does once, before its first step, goes into `once()`, a generator: it is run in slices, at the turn it has in every other step, and where it yields a promise it waits for that. Also in a
  game that opens with a letter and stands still from the beginning: the place stands behind the paper.
- What a big place still has to do once its maker has everything he gives back goes to `engine.afterwards`: it is done in slices where the game's `*build` stops at a `yield`, or as soon as
  anybody asks the world for something. Take what you need of `g.rng` before that: its numbers come in the order in which they are asked for.
- A house or a country has to be handed over at once and takes half a second. `inPieces` (`place/pieces.ts`, `engine.later`) gives a stand-in for it, which is the house as soon as that is
  made: in slices, where the `*build` stops next, or on the spot if somebody asks it anything before. So a game says `yield` right after `g.place.house(...)`, not three lines further down.
- A long search whose answer depends on nothing but its question asks `known(question, search)` (`core/known.ts`): the packer puts the answers of the first world into the file.
- The packer also writes down what the first world needs of each thing (`Assets.seen`): colour pictures go to the card while the world is still being built, and trees of shapes that bodies meet
  are made while everything else is unpacked.
- **And when it is needed** (`when` of a library thing): at which `yield` of the build, in the first step, so many seconds into the title's scene, or never in it. A title waits only for what its scene begins with.
  Everything else is unpacked while it runs (`Assets.trickle`); its time stands still if something is late, and if a game asks for something sooner than it did while it was packed, its world is
  begun once more when all of it is there. The files lie in the page in that order, so on a slow line the title comes before the page has. `play` is the same for the world in which a player begins, as far as
  its build goes: before the first step of his own run everything is there, and the last of the page has arrived (`AssetSource.whole`), for the sounds lie at its end. So a game gets its title sooner by asking for a thing where it
  needs it, and not at the beginning of its build. The packer watches the scene for fifteen seconds longer than it lasts, since it runs behind the card first. Where it has stopped (`Take.watched`) the scene waits until everything is here;
  so does the next one, and what the title makes of the card's speed. Whoever begins a world after such a wait looks first whether somebody has begun another one meanwhile: a title has taken his run away from whoever had pressed Play.
- **Sounds are not unpacked before somebody hears them.** The game itself only asks how long a recording is and how loud from moment to moment. The packer has listened to all of them, those over a radio as well, and writes that into
  the page (`ears.bin`, `sound/clip.ts`); the studio waits for one that is still being unpacked: 10 to 30 thousandths of a second, on a slow computer a tenth. A click is over by then for the game, so the studio keeps what was last said of it. In the tools everything is there from the beginning, as `listen` needs it.
- three.js tells shaders apart by the nodes they are made of. Materials that differ only in pictures and numbers should share one set of nodes and ask the material for the rest
  (`people/look.ts`): putting one shader together takes 3 to 10 ms, and nothing else here is so easily done a hundred times for nothing.
- **Nothing of this may change a world.** The same seed gives the same tape, whoever did the work and in whatever order it came back. `tests/start.test.ts` holds trees, people and woods made by
  helpers against those made here.

The loading screen is written by the packer as readable HTML (`tools/lib/loading.mjs`), because it has to stand there before anything is unpacked. The same screen, with its words in one
list, shows below STBY when a restart takes longer than a moment, and says it when a game cannot go on, with a report to copy (`core/report.ts`). Its bar is moved by an animation of the browser's
compositor: a bar moved by script stands still exactly when somebody wonders whether anything is happening.

## Conventions

- Metres, seconds, kilograms, Y up, -Z is north. Headings in **degrees clockwise from north** (0 = -Z, 90 = +X). Angles in options are degrees.
- A place is `[x, z]` (put on the ground) or `[x, y, z]`. `facing` takes a heading or a place to look at.
- Speeds are m/s in code; option names say so when they are not (`kmh`).
- Light: lamps in lumens (`lm`) and kelvin, daylight in lux. The camera's exposure does the rest.
- Randomness only from `g.rng` (seeded). Time only from `g.time`. Same seed and same input give the same tape.
- Sequences are generators: `g.run(function* () { yield 2; yield ranger.say('...'); })`.
- Engine source: TypeScript that Node can run directly (no enums, namespaces, parameter properties), imports end in `.ts`,
  WGSL in template strings marked `/* wgsl */`. Public methods start with `options(...)` or `choose(...)` from `core/errors.ts`.
- Every system is a class with `step(dt)` (fixed 1/60 s) and optionally `frame()` (once per picture), registered with the engine.

## One picture

```
input -> fixed steps (scripts, game.update, people, vehicles, bodies, camera holder) -> scene sync
 three.js     G-buffer: albedo+roughness, normal+metal, emission, motion, ids, depth       (engine/src/render)
 our shaders  people made of soft blobs, sorted and blended into the same G-buffer          (engine/src/render/blobs.ts)
 our compute  direct light with traced shadows, bounced light, reflections, fog, denoise   (engine/src/light)
 three.js     glass, smoke, rain and other see-through things, lit from the same light     (engine/src/render)
 our compute  lens -> shutter -> sensor -> electronics -> tape or film -> playback         (engine/src/camera)
 canvas       the whole window, whatever its shape (camera/frame.ts)
sound: sources -> distance, walls, room -> microphone -> gain control -> tape -> speakers  (engine/src/sound)
```

Everything that makes, blocks or bounces light is an ordinary three.js mesh in `g.scene`; the engine converts materials and
builds the ray structures by itself. A game that adds its own mesh, with its own geometry, gets lit, shadowed, reflected,
collided with and filmed like everything else.

People are models, or they are made from photographs: then their library item has a file `blobs`, some 40,000 soft coloured spots (Gaussian splats) that bend with the same skeleton
(`people/blobs-file.ts` is the format, `people/blobs.ts` what becomes of it at load). Each spot says which garment it belongs to: none, top, trousers or skirt, shoes. So a dye takes a
coat down to its hem and leaves the belt alone; `tools/person/garments.py` finds it out, and files that do not say it are guessed at load. They are in the G-buffer
before light begins, so nothing after it knows the difference. Rays never meet them but a plain body made from the blobs themselves (`people/shell.ts`), which is also what a far crowd shows and what lines the gaps where cloth is pulled apart. Its head is the
outline of the blobs with peak, rim and chin (`people/husk.ts`), so a cap shades the face under it. The plain body lies only nearly where one sees the blobs, and its
pieces are stiff: a ray that leaves such a person may begin inside one of them. So it looks twice at what it meets close by (`leave` in `light/trace.ts`): what ends with a face that looks the way
the skin does is his own sleeve and not there, an arm over his belly is.
What all views share lies on the card once (`BlobStore`, 2 MB for each id); every view sorts and blends its own people (`BlobLayer`), whatever its size.

Nobody's face is shown unless he has `signed` (`camera/faces.ts`). That is what the footage of the time looks like, and the one thing no engine draws well is gone. The box lies where a studio had it: after the
camera's electronics and before the tape, so its blocks are free of sensor noise and soft from the tape; on film before it is developed. The world says where a head is (`userData.head`, gathered by the
scene sync), the card counts in the same picture how many of its pixels (`FLAG.face` in the ids) can be seen, and so nothing shows through a wall and no face is there for even one picture. Every recorder has its own box.
Mirrors show the plain body, which has no face to speak of. Game rules never read any of it.

The sky is physical (air, haze, ozone); its six colour numbers are fitted to a calculation over the whole spectrum, because the usual samples at
three wavelengths make every dusk violet. Its clouds are a lit volume (`light/clouds.ts`); a closed deck takes its light from above, not from a low sun. They are marched twice: coarsely into the
512 x 256 map that lights the world and shows in reflections, and per pixel at half size for what the lens sees directly, so they stay
sharp through a long zoom.

Two questions sound alike and have different answers. `g.world.sees(a, b)` asks what is **solid** (bullets, minds, footing).
`g.engine.clear(a, b)` asks what is **drawn**, triangle by triangle; cameras that
look for a place use it, because a noise barrier or a tower block beside a road need not be solid. What hangs before a
window the house says itself (`Veil` in `place/buildings/shell.ts`). It knows what stood there when the
world had been built and what has grown since, and leaves out what has moved or gone. People, crowds and vehicles are never in it, for pictures bring what rays see of them and take it away again: vehicles,
whether they drive or stand, and doors are asked of `g.world.passing`. So the answer never depends on whether a picture has
been drawn, and a run goes the same way unwatched, filmed at three moments or at thirty. Whatever a game's rules can read is worked out in the steps.

Nor may it depend on the machine: two who play one round of 52in1 must play the same run, and one of them may be found too slow in the middle of it. So the trees that `clear` walks are not the
graphics card's (80 bytes per triangle, 53 MB in big-feet), which a phone has no room for, but a small copy that every machine keeps (`Opaque` in `light/bvh/core.ts`: 16 bytes, 11 MB): corners on
a grid of 16 bits, eight triangles to a leaf that share them. What `engine.low` changes is the picture and nothing else (`tests/filming.test.ts`: "play the same run").

A `View` owns everything one camera needs (G-buffer, light history, recorder), so inset pictures, monitors in a control room and
a second cameraman are just more views.

## What a picture costs, and what keeps it cheap

Measured on an RTX 4070 SUPER at 1920x1080 (`./gecam speed`): the card needs 4 to 8 ms for a picture, the page 5 to 7. Both have rules that are easily broken without anybody noticing.

**On the card nearly everything is rays.** A pass that traces does 230 to 600 million rays a second whatever one does to the walk: wider nodes, sorted rays and rewritten loops gave a few per cent, or less than nothing. So the
way to be fast is to send fewer, and there is a catch: *a dot that leaves its ray out saves nothing as long as others in its group of 8 x 8 send theirs.* The group takes as long as its slowest dot. Whoever saves rays by
chance decides for whole groups (`teaches` in `light/shaders.ts`), or for all rays of one kind.

- Shadow rays go to lamps by how much of their light would arrive (`worth`): one that adds 0.2 per cent to a dot is asked now and then, and counts for as many times more.
- The light memory is a hash grid of 524,288 places. When it was smaller it was full in four of five games: rays found nothing there and went on bouncing, the picture lost up to 3 per cent of its light and flickered.
- Air behind a wall is lit one time in four, and clear air half as often as fog. Its cells are longer than a wall is thick: those a wall goes through, and the first few behind it, hold the light of the air in front, or daylight would glow through the walls of a misty room.

**The ray world is made of two trees** (`light/rays.ts`). The *lasting tree* knows what stands still, and looks into large things: a house, a road and a wood's floor lie across each other, and a ray that entered each by itself
would do most of its work twice. It is built beside the game, a millisecond in each picture. The *quick tree* knows what moves and what has just come; as long as
that are the same things it keeps its branches and only measures its boxes again (`measured`), and it is built anew when these have grown into each other. What stands there once and is not turned
lies on the card where it is in the world, so rays go right on into it; everything else costs as much as five nodes more. A shape that nothing has any more stays until its room is wanted: stretches of road come and go.
A large shape that comes while the game runs is drawn at once and gets its tree from a helper; it throws its shadow some pictures later (`SceneSync.later`). A shape whose corners move (a cloth, a jelly, a sea of a game's own) keeps its tree,
which is bent along with them as long as geometry, index and count stay the same. The tree over all things is made anew once a quarter of them are gone, or every ray would wander through empty rooms. A game may add a compute pass of its own (`g.scene.userData.passes`, `tests/labs/funnel`). `tests/rays-card.test.ts` walks the card's own buffers against brute force.

**Things that have not changed are drawn again without a question** (`render/still-draws.ts`). three.js asks some twenty values of everything it draws, and most of a world stands still. For that to work a shader has to say what it
asks: a number that is the same for all things (time, wind, the lens) is made with `forAll` and sent once; what it asks of a thing's `userData` is named with `ofThing`; what never changes is `fixed`. A plain `uniform()` in a
material still works, but whoever wears that material is worked out anew in every picture. three.js keeps one of each drawn thing for all cameras, so it is told each time whose picture this is, and what counts as moving is asked
of each camera by itself: a second one takes fewer pictures. `tests/still-draws.test.ts` plays the same run in two pages, one of them all three.js, and compares every camera's G-buffer to the last bit. All cameras of a page share their shaders (`Common` in `render/gbuffer.ts`): with outputs of its own a second camera would build every
shader of the place once more, in its first picture.

**A picture that comes late is seen, a mean is not.** Nothing may take long in one picture of a running game:

- What a kind of thing needs once is worked out ahead, a part in each picture (`Fleet.may` for a car's signs, wheel and lever), or by a helper (`engine.foresee`, `TriMesh.ask`), or while the world is made. New shaders are built
  one after the other, two milliseconds at a time (`gate` in `tools/lib/bundle.mjs`), and what they are for shows when they are there (`engine.expect`).
- Writing is painted by the processor (`penOn` in `ui/lettering.ts`) and goes to the card only when it is another one (`ui/witness.ts`). No `filter` on a canvas: it takes the whole sheet for every stroke, 2 ms each time.
- The search for ways remembers what it has found out about the floor. A door that moves makes it forget only the floor round that door. Whoever has time to think asks through `Patience` (`world/paths.ts`), a few squares in each
  step: a suspect who looks for a way out took 47 ms for it, and now one or two at a time. It counts squares and not milliseconds, or the same run would go otherwise on another machine.
- What there is none of is not drawn: shells, splinters and marks are out of sight until the first one falls, but not in the first pictures, in which their shaders are built. Of a large table only the rows that have changed go to the
  card (`Underfoot.send`: 8 kB instead of 400).
- Helpers stay when a world stands (`rest` in `core/aside.ts`): whoever comes into a running game gets his ray trees from them, and the next world is made in two thirds of the time, because a new helper has to learn all of its work
  first. Each holds some 25 MB, so a phone keeps one.
- What the card has built for a world stays for the next one (`Kept` in `gpu/gpu.ts`). A browser knows a pipeline again only as long as somebody still has it: when the page had cleared up in between, the same forty shaders were
  translated anew. And it goes by their text: values that all things share stand in the same order in every world (`ORDER` in `tools/lib/bundle.mjs`), or the land was built twice, a third of a second after the click on Play.
- Lists, closures and small objects made for each thing in each picture add up to 50 MB a second, and the page stops to clear them up. A number kept outside of a function is an object as well: keep such in a `Float64Array`.
- In a large place much of the time goes into coming by its things at all: a film lot has six thousand, and a walk through them takes 0.4 ms right after another one and more than 1 ms otherwise, for most of it is fetching them from memory.
  A picture used to take seven such walks. Now `SceneSync.update` hands what it has found to whoever needs it: to three.js for each of its three passes (`render/listed.ts`), and to the memory of where everything was. That is
  0.7 of 9.7 ms on the lot. Who needs all things for a picture asks there and does not walk again.
  Only on a divided screen three.js still looks for itself: what lies on the ground, rain and heads come and go there for each lens (`through`), when that list has long been made. What belongs to a thing is written down at the thing (`gcEntry`, `_gcRow`, `gcState`, `gcBeen`) and not in a `Map` beside it; at a material with a line before its name, or three.js takes it for another material and puts its shader together anew.

What is worked out once for each of thousands of dots or corners, as people are unpacked (`people/levels.ts`, `stretch.ts`, `husk.ts`, `shell.ts`), has no lists, closures or `[a, b] = ...` in its inner loops, but numbers with names and
flat arrays: the loops for which that was all became three times as fast, and unpacking somebody takes two thirds of the time it did. Every helper has to learn such code first, which costs the browser as much as the work.

Tried and of no use: comparing where each thing stands with where it stood, so that three.js need not work it out again (the comparing reads more memory than the working out); letting go of unpacked pictures once the card has them (a
third of the memory, but games paint with them); laying all matrices side by side in the order in which they are visited (0.1 ms of 9, and whoever holds on to one has an old one).

### In somebody's hand

Measured on a Galaxy S25 (Adreno 830), in its own Chrome. It used to get 8 to 20 pictures a second with the light of a weak computer, and holds 30 with its own (`LIGHT_QUALITY.phone`). Three things are different there:

- **A ray's list of what it still has to look at must fit into the registers.** With more than 16 places the chip keeps all of them in slow memory, and each ray takes twice as long (`SHORT` in `light/trace.ts`). Sixteen are enough: at
  most one dot in 2400 has a ray that needed more, and then the farther half is left out. A graphics card does not care.
- **Six sevenths of a picture are rays**, so there are a third as many: two dots beside each other share the rays of one and take turns (`pairs`), light that bounces is worked out for a quarter of the width, dull things mirror nothing, and the
  lamp grid is kept up by quarters. A room still gets 97 per cent of the light it should have (`tests/browser.test.ts`).
- **The chip gets warm.** After a minute of full work it runs at a third to a half of its speed, and stays there. So a phone takes 30 pictures a second and not 60 (`Engine.most`; Settings has the other one), and when it does not keep up the
  light gets coarser by a step, and finer again later (`Session.warm`, `Engine.ease`). With little to do the chip slows down by itself: how long it takes for a picture says nothing, only pictures that pile up do.

Tried there and of no use: the ray tree in textures, several nodes in one turn of the loop, nodes read as whole records.

To measure on a phone: `adb reverse tcp:PORT tcp:PORT` makes a server of this machine its `localhost`, where a browser allows WebGPU; `adb forward tcp:9222 localabstract:chrome_devtools_remote` reaches the page, but only while the browser is
in front. Read the clock along with everything (`/sys/class/kgsl/kgsl-3d0/devfreq/cur_freq`), or a warm phone looks like slow code.

## Every window

The machines of the time recorded 4:3, and everything about them was measured there: at 4:3 the picture is 720 samples by 480 lines and must stay what it is, bit by bit. In a window of
another shape the same camera sees more: `camera/frame.ts` says how much, for every width by height from 0.3 to 4. A wider one keeps the 480 lines and has more samples; an upright one has
more lines, because it is a phone and held close. What a machine does to the picture is counted in lines, samples and angles, never in shares of the picture: so grain, noise, glare and
distortion are as large in every window, and the light meter looks at the same 4:3 middle.

- **The light** has a budget of pixels, 432,000, and spreads it over the shape. Where the picture is under some 500 pixels high on the screen it works as little as on a slow machine (`detailOf`).
- **A resize** (`Engine.fit`, `View.resize`) waits until the window is at rest and is done at the start of the next picture. Only textures are made anew, through `gpu.renewable()`, which
  frees the last ones; shaders, exposure, focus, the light known of the world and the run stay. Until then the page stretches the last picture. More or less light (`Engine.lighten`) may come between two pictures, while
  something is being compiled for the card: so the targets of three.js have their new textures at once (`GBuffer.resize`). Without a depth texture there is no format to go by, the pipeline fails, and the thing is never seen.
- **What is written** asks the picture for its measure, a `Space` (`ui/space.ts`): square units, one line high. There is no width or height to import, because two pictures can be up at once.
  Goal, tips and prompts are written by the machine that records, in its own letters (`ui/told.ts`): a crisp box over a worn tape gave every picture away. Only on phones they lie on the page, within reach of
  the thumbs (`ui/over.ts`). Both ask the same `Room` for a place, and go round whoever is filmed. Then they stay there: nobody reads what hops about. A hint gives way once, to what has no
  other place. On a phone it goes to the nearest free one then, and it is put from the start where it can stay: clear of what comes up a moment later (`Ui.ahead`, `Thumbs.later`: the next
  reading, speech at its usual line, a button that pops up or that the game has announced, the faces of whoever is near), and rather a second or two later than onto a face. Which cards are up
  changes nothing for the others. Words that are up keep their line until others come, and new ones are written above a hint at the foot. What a player had been told before a talk (the game holds him still,
  before somebody) waits until that is over (`Hud.talk`). What people say stays in the recording even on a phone, and still goes with a flick as those cards do: a finger that comes down on it
  takes hold of it (`Hud.grab`), unless it goes up or down, for then it means the view or the stick.
- **Speech stands at the foot** (`Ui.berth`), where a caption decoder has always written, with two exceptions. What the thumbs leave of an upright picture ends in the middle of the view, where road
  and sky meet: whoever drives has it in the sky, clear of the horizon and of every head. Not so whoever walks: he looks up and down, and heads near him reach far into the sky. The cards keep off the
  horizon in every game. And a second picture at the foot does not drive speech up into the view: it stands beside that, in shorter rows if it has to.
- **Rules never ask the window.** `g.cam.inFrame` and `g.cam.shot` always mean a 4:3 picture, or whoever has a wider screen would find people sooner, and no run could be played again
  elsewhere. The same seed gives the same run at every shape (`tests/window.test.ts`). `g.cam.onScreen` is for the eye alone.
- **Nobody comes or goes in anybody's picture.** Creatures, traffic, comrades who fell behind, whoever is put somewhere else because nobody sees it asks `g.cam.maySee`: one frame for all, as
  wide as the widest window there is, 4 to 1, and as high as the longest phone. Asked with `inFrame` they would come out of nothing at the sides of every ordinary screen.
  Ask for all of a body, its shoulders too, and for a second picture from where that camera stands (`witnesses` in `people/lurk.ts`, `onSecond` in `vehicles/crew.ts`): how far it is from the first one says nothing.
  The boxes round which people walk have no windows: whoever sits in a car, and a lens that looks out of one, is asked of its panels instead (`clear` in `camera/index.ts`, `shows` in `vehicles/index.ts`), through glass and not through metal.
- "4:3, as it was" in the settings brings back the old picture, the edges of its tape and the black around it; so do the tools without `--size`.

## Several players

`together` in `game({ ... })` names the ways (`core/together.ts`, in the words of 52in1's checker). In such a run everybody has a **seat** (`core/seats.ts`): a `g` of his own, which inherits everything from
the run and puts his player, hands and buttons in front, and with a picture of his own his camera and screen as well. A class of the engine that is made with it finds his without knowing it. What belongs to
the world asks for all of them: `playersOf(g)`, `eyesOf(g)`, `lensesOf(g)`, `driverOf(g, car)`, `wearerOf(g, body)`, `framed(g, p)` and `mayBeSeen(g, p)`. **Where anybody could be meant, `g.player` is a mistake.** Alone these are lists of one, and a
run without `together` is what it was, step for step. Whatever meets a body in the world, cars, bullets, doors, grass, asks `presentOf(g)`: until the game has put a player somewhere he stands nowhere, and not at
[0, 0]; in a scene that is only watched (`controls: 'none'`) that is so to the end.

- **In whose name.** `g.as(p, fn)` sets whose turn it is; sequences, timers and `use` remember for whom they were begun. In nobody's name `g.ui` and `g.cam` speak to everybody (`core/everyone.ts`).
- **One picture for all**: a `Group` stands in for whoever is filmed (`camera/group.ts`), the leash keeps everybody in it (`action/leash.ts`), names stand over the heads (`ui/marks.ts`).
- **A picture each**: `engine.divide(n)` gives every pane a `View`, a `Ui`, a `Sheet` and a `Hud` (`render/panes.ts`). A pane is lit as finely as its size on the screen deserves. Where the card is too slow they are
  taken in turns, every other picture each. Code that draws for one eye has to know two calls, made for every pane before it is drawn, and never without panes:
  `through(view, eye, dt)` arranges what this lens sees (plants, rooms, sprites, rain), and `unseen(view)` names what it does not see (the hands of the others, their dashboards) while light and shadow still do.
- **What outlives a run must not hold it.** Inputs, settings and the page's own screens go on from run to run: whoever listens to one of them stops when his part ends (`Hud.drop`), or every restart keeps a whole world. What is
  written to a player's `g.engine` is written to the one engine (`engineWith`); a method that writes to the run writes to `this.root`. Menus lie over each other only where they answer to the same input.
- **Elsewhere**: a seat is `here`, `net` or `bot`. For the last two `render/blind.ts` stands in for the picture, so that `inFrame` still answers. `core/link.ts` is one run on several machines: every copy builds the same
  world, one decides what happens, the others are told. Things made in the same order have the same number (`Things`); `take`/`give` say where one of them is, `facts`/`learn` what changes seldom, `run.grant`
  what somebody has asked for. A new thing that changes during the game needs these four, or the others do not see it change. What travels, when and how: "One world on several machines" below.
- Tests: `tests/seats*.test.ts`; to look at: `tests/labs/seats` with `--together`.

## Parts and what they promise

| Folder in `engine/src` | `g.` | Promise |
|---|---|---|
| `core/` | `g` | Clock, fixed step, scripts, seeded random, errors, settings, title / pause / results flow, attract mode, clip recorder |
| `gpu/` | - | Raw WebGPU helpers |
| `render/` | `g.scene` | Scene sync, G-buffer, materials, instancing, decals, see-through layer, quality scaling |
| `light/` | `g.light` | Ray structures, lamps, sun and sky light, bounce, reflections, fog |
| `camera/` | `g.cam` | Camera models, electronics, holders (hand, shoulder, chest, head, dash, tripod, wall, helicopter, a person filming), captions and date stamp, insets, cuts |
| `world/` | `g.world`, `g.sky` | Ground, collision and rays on the CPU, paths for walkers, what falls and floats, weather and time |
| `place/` | `g.place` | Generated places: houses, rooms, streets, shops; forests, mountains, shores, the sea; roads, tracks, airfields |
| `props/` | `g.props` | Placing library models, furniture that opens, signs, things that work |
| `people/` | `g.people` | Library people: walk, run, look, talk with lip-sync, gesture, sit, aim, fall; simple minds |
| `vehicles/` | `g.vehicles` | Cars, aircraft, boats: driving models, drivers, traffic, races, cockpits, lamps, engine sound |
| `action/` | `g.player`, `g.weapons`, `g.fx` | The player's body, using things, weapons, damage, smoke, fire, sparks, glass, rain |
| `input/` | `g.input` | Actions over pad, keyboard + mouse and touch; prompts; DualSense extras; virtual pad for autopilots |
| `ui/` | `g.ui` | On-screen display burned into the picture, subtitles, menus shared by all devices, the phone layout |
| `sound/` | `g.sound` | Library sounds in space, engines, voices, room acoustics, microphone and tape |
| `hub/` | `g.round`, `g.standing`, `g.challenge` | Rounds with others on 52in1.com: clock, ghosts, one world on several machines, challenges, what counts; the scenes of the title; what the head of a finished page says of its game |

`tools/` holds the command line (`gecam new|find|look|help|check|shot|film|play|keys|sound|screens|voices|build|test|package|hub`), `library/` the assets with
`index/*.json`, `games/` the games, `tests/` the engine's tests.

## How people move

Twelve hundred movements, and one record for each, in the file of its set (`people/moves/going.ts`, `house.ts`, `together.ts` ...). What a word in a record means stands in `moves/kinds.ts`, at the word. `find`, `look`, `help
moves`, the packer, the tests, BACKLOT and the engine read these records and nothing else: a movement that has none does not exist, and one that has none of the rest cannot be forgotten somewhere.

**A record** says what one sees (`about`), which words lead to it (`also`), what has to be there (`needs`), and how it is done: with recordings (`m`, `f`), with hands set by hand (`keys`: at which second which hand is where and in
what shape), or both, a recording whose hands are led where they belong (`touches`, `spot`, `duet`). `code` is the line that the bare stage of the tests really runs, and the line an agent copies.
What people ask for in their own words lies apart, in `moves/asked.ts`: only the search reads it, no game carries it.

**Recordings** are free ones from a dozen sources, cut, turned round, cleaned and packed by `library/make/people/more.mjs`; which piece of which take, stands in `library/make/people/moves/<set>.json`. A page takes along only those it can play: the
packer looks for the names of movements in the source of the game (`playedBy` in `tools/lib/moves.mjs`), and for the things they bring.

**One picture of a body** (`Body.pose`) goes from the coarse to the fine, and each step may only correct what the one before has done:

1. The recordings by their weights: one for the whole body, others over it for arms and head (`motion`), how somebody like him stands while he waits (`stance.ts`), hands set by hand (`keys.ts`).
2. The hips: lower where he bends down to something, on the seat where he sits, higher where he climbs (`pelvis` of each worker, `level.ts`, `lie.ts`).
3. The feet find the floor and stay where they are as long as they carry (`stand`, `gait.ts`); a threshold, a pedal or a rung may ask for one of them (`legs`).
4. Head and eyes look at whom he looks at (`look`), and the hands take what they hold, whatever it is and however big (`inhand.ts`).
5. **Workers** have the last word about hands: somebody who holds a handle (`handle.ts`), lays a hand on a shoulder (`touch.ts`, `duet.ts`), carries a crate, works a tool, holds on to a rail. A worker says for each hand how much of it
   he wants (0..1) and where, and the arm is bent to it. Whoever wants to add a kind of contact writes a worker (`interface Worker` in `body.ts`); there is no other place where hands are moved.
6. What no body can do is taken out at the end: hands in the head, elbows that flip over, a hand that is home in one step after it let go.

**Who decides what he does** is `person.ts`. A *deed* is an act of the whole body, *over* one of the arms alone, a *trip* a way, and *passage* (through a door), *boarding* (in and out of a car), *crossing* (over a wall) and *pair* (two people) take over
for as long as they last. A new order ends the old one softly: everything there has a way out from every moment of it. An `act` for two sends the first one to where the recording had them stand, begins both at once and keeps their hands
together, be they tall or small (`nearness.ts`). *Joints* are the first and the last step of a walk, and a turn on the spot (`joints.ts`): recordings, taken wherever his way goes straight ahead for long enough; a way through a real place is a chain of points a foot apart, so
that is asked of the chain and not of its first link. A shut door on his way waits for his hand at its knob (`takesKnob`); for whoever runs, fights, leads somebody or has both hands full it opens as he comes, and so it does when his hand could not get there. While nobody asks anything of him he does small things by himself (`habits.ts`): one of twenty-three, by mood, clothes and weather, never the same as his neighbour.

**What one hears of it** stands in the record as well (`sounds`): seconds, measured in the recording (`tools/moves/hear.ts`), and words (`moves/heard.ts`): the same cough is a man's or a woman's, a fall is another one on a mat, what is put down sounds by what it is. `noises.ts` plays them
from the hand or the mouth, each time another take, at any speed, and stops with him; in a shared world the copy that decides tells the others. The packer reads the same words: a page has the sounds of its movements, in the voices of its people. Feet, doors, furniture and things that make their noise themselves are not in the records.

**What holds it together** is measuring, not looking alone. `check()` in `tools/moves/check.ts` plays any line of code with the real engine in Node and says what a viewer would see: a joint that leaps, a foot that slides, a hand that stays short of what it should touch,
feet in the floor. `tests/moves.test.ts` does that for every movement; its table `LET` names the few that may (a foot slides on ice), with the reason. `tests/backlot-lab.ts` plays whole scenes on the whole lot in the same way. `./gecam look` and `tools/moves/scene.mjs`
draw both without a browser. Numbers find what is broken, they do not find what is ugly: every new movement is watched, on a man and on a woman.
And what is right on the bare stage may be wrong in a place: there no wall, no way of many points and no second door-opener is about. `tests/backlot-lines.test.ts` plays the lines of the catalogue where BACKLOT shows them: an order has to do what it says, whoever is asked for
stays in the visitor's picture until he is done, and nobody else stands before the lens.

## Places side by side

A generated place that brings its own ground reports its yard with `g.world.claim(new Claim(...))` (`world/claims.ts`). Nature yields to
it, whichever was built first: its land is level at the yard and lies below it, nothing grows there, and the hills at a wood's rim do not
bury the neighbour's meadow (`Ground.beside`, `yields()` in `place/nature`). A new kind of place needs only the one line with `claim`.

## Small things on the ground

Nothing gives a place away as quickly as ground that is only a picture. So stones, blades, leaves, twigs, crumbs and weeds lie within ten metres of the lens on
every level ground out of doors, a game's own mesh as well (`place/nature/strew.ts`, set up by the world with the first step). `underfoot.ts` asks the world with rays
what lies there, some forty in a picture and all at once after a cut; the graphics card sows by place, so the same stone lies at the same spot whenever one comes
by. One draw for each of two materials, nothing in the ray world, nothing the rules could notice. Colours come from the material of the ground (`toneOf`), or from
`userData.turf` and `userData.soil` where only a shader knows them. Places that grow by themselves say `userData.sown`.

Wear in houses is the same thought indoors: `Room.wear` and `untidy` (`place/buildings`) put marks where hands and feet go and things where nobody has to walk. Both
use a chance of their own (`rng.fork('wear')`), so that no wall, door or chair moves when they change.
On a divided screen every lens has a map of its own (`through`), and people and players leave prints where the ground keeps them (`fx.tread`).

## Open water, and floors that move

**One sea for eyes and hulls.** `place/nature/waves.ts` holds twenty waves and says where the water is at any second, twice: as WGSL for the picture and as TypeScript for whatever floats. A test runs the shader's text and compares
the two. They follow from the clock alone, so every copy of a shared world has the same sea without a word being sent; only its height is told when the rules change it. The net of points round the lens (`sea.ts`) is a hand's breadth fine at
the feet and goes to the horizon. Waves turn over in no picture: where the crests get steep there is foam. White water that something has left (bow, propeller, a swimmer) is drops of foam painted into a small map round the lens. The light
does not trace the waves: for rays there is one level sheet below the deepest trough, and what a slope mirrors at a flat angle is never below the horizon, or crests would have black edges.

**Boats.** `vehicles/boat-hull.ts` is only numbers: the hull as columns that are each more or less deep in the water, drag, a propeller and a rudder that bite only in water, bumps; it knows nothing of the engine and is tested without it.
`boat.ts` is the vehicle: wheel, lamps, wake, sounds, the door of the wheelhouse, the step over the rail. No water shows inside, because the sea leaves out what lies within the outline of a hull, as far up as its rail (`Hull.skin`), until it has gone down or lies on its side (`full`): then there is water in it as everywhere,
and whoever was on board swims. A boat steered by nobody is still a body in the waves; at its rope with nobody near it only rides them, which costs no ray. Cars float for some twenty seconds, fill and sink (`Car.soaks`); for aircraft the water is ground on which wheels do not roll.

**People in it** (`people/swimming.ts`). The sea looks in every step who has got into deep water, whatever brought him there, and gives him a `Swimmer`: from then on that one says where he is (`Person.step` asks him before anybody walks) and how he lies
(`Body.afloat`: laid over whatever he does on land, under what his arms do besides). A body in the water moves as the water does; his own weight and the way he fell in only count against it, or he would swing after every wave. The recordings are of swimmers on a
bench: `library/make/people/moves/water.mjs` takes the bench out of them, and in each the water stands at the same height. Out of the water, over a rail and off a quay his place goes with his hips, so that another machine, which hears no more than his place and the name
of what he does (`busy`), shows the same. Whether a way leads through the water is decided in one place (`Swimming.enters`): never to a place on the floor he stands on, never from a boat under way unless he is told to jump, and to a dry place only
where deep water lies between and one gets out behind it. Whoever has no such way stops where the ground ends (`Person.edge`). Before any of this it is asked whether he only has to step across (`people/aboard.ts`): from a quay over the rail of a boat and back, from where the gap is narrow and he can get on afterwards; that is the recording of `climb_over_rail`, its way
made as long as the real one, and each foot finds the floor of its own side (`over.floor` in `body.ts`). A game without a sea has none of this: person and body only know that `afloat` is null.

**Whatever moves takes along who stands on it** (`world/carry.ts`): before anybody walks and once more after vehicles have moved, everybody afoot is taken where his floor has gone, with his feet (`Body.carry`), his outstretched hands and his lens, and so is every car that stands or drives on it (a ferry, a lift). It works
for anything that was added with `moves: true`. Whoever has fallen lies on it (`Limp.carry`), and what is put down there (`at: boat.spot()`) becomes a part of it and is solid where it is now; what falls or is thrown there (`world/tumble.ts`) flies and lies as seen from the deck, and takes the way of the boat with it over the side. Ways on a deck are looked for in the deck's own space and on smaller squares (`deckOf` in `world/paths.ts`): on the squares of the world the narrow way past a wheelhouse was there or not, as the boat happened to point. Two who do something together have their recording's room
on the deck as well (`Duet.carried`), and every place somebody makes for on a deck is a place of the deck (`Person.goesTo`, `moored`). On other machines somebody on a deck is told in the boat's own space (`onDeck` in `hub/world.ts`): told as a place in the world he would stand in the water behind it, for word of him is always a little old.

**What is on a road.** Ordinary drivers (`Follow` in `vehicles/drivers.ts`) reckon with other cars, with everybody on foot and with every barrier and big door that is down (`vehicles/afoot.ts`, looked up once a step when the first of them asks); racers and chasers do not. Nothing else is seen by them: a
ray along the way would meet hills, hedges and bridges, and traffic that stops for no reason is worse than a car that runs into a post. What is light (`world/loose.ts`: a weight for some sixty things of the library, `loose` for anything else) is no wall for bodywork at all: the copy that decides throws it (`Vehicles.strews`), and it falls
like everything that falls (`world/tumble.ts`).

## Who is playing

`g.demo` is true on the title screen only; `g.auto` whenever the autopilot has the controls, so also in `gecam play`, `shot`, `film` and in
tests. Checkpoints (`g.checkpoint(name, data)`) live in the session; the run that starts from one finds the data in `g.from`. How the
place was reached goes with it: a run from where somebody came with the help of dev mode keeps nothing either, and one from an easier
game counts for that game's record.

## When a game fails

In the tools the first error ends the run and names the line of the game, also for a loop that never ends (`stage.mjs` asks the debugger). In the
finished page it is reported once and must not take the menus along: the title goes on with the next demo, a player can pause and leave, and a run that
cannot go on shows TAPE ERROR, from which any button starts afresh (`Session.failed`).

## The same run twice, and together with others

A run is a function of its seed and of the controls in each of its 60 steps a second: no wall clock, no `Math.random`, and pictures and sounds never feed
back into it (`tests/templates.test.ts`: "goes the same way whether or not somebody films it"). That is what makes `--runs`, `keys --on`, checkpoints and
replays possible. What only a picture needs (how a head turns, where a foot lands) may be worked out for pictures only, as long as no rule reads it.

**Rounds on 52in1.com** (`hub/`, `./gecam help hub`) rest on it. Up to four pages, each at its own player's, build the same world from the hub's seed, and no game has to do
anything for it. The head of the page asks for the round before anything is unpacked (`tools/lib/head.mjs`), or a big game would miss the roll call. The session builds one world,
stands by like a camcorder until the hub's clock reaches 0, and from there that clock says which step is due (`RoundPlay.due`): a slow machine catches up, skips what it
could never catch up with, and is not behind for ever. Every second step carries where the player is to the others, as a row of numbers with the world's own time in it (`ghosts.ts`), never more
than 30 a second. They show him as a ghost, half exposed: somebody on foot a moment late, so that his steps are whole ones, a car or an aircraft carried on to where it is now, because at 60 metres
a second a moment late is a car length and more. Ghosts take part in nothing: no rule, no ray, no shadow, no sound. What another page says is somebody else's word: it is read against what this
page has, builds at most one new figure in two seconds, and is never an error. A page that nobody looks at goes on by the timer of a worker. One that was loaded again begins at a 0 of its own, so
everybody is shown by his own clock (`round.ts`), and has heard nothing of what was said once: every page asks the others what they look like when it begins. Whoever has to hold out in a challenge has to be there,
which a slow machine is and a phone with something else in front is not (`RoundPlay.present`). `hub/` knows nothing of the network but the hub's own client (`tools/hub/session.js`, never edited), and is tested
with the hub's own code on one virtual clock: with a stand-in for the game on a poor network (`tests/hub-lab.ts`), and with the engine's own session and whatever can go wrong (`tests/hub-real.ts`).

**One world on several machines** (`hub/world.ts` for both sides, `host.ts` for the copy that decides, `guest.ts` for the others) stands on `core/link.ts`. Every copy builds the world and takes its first
step; from then on one of them runs the rules, and the others hold still (`run.follow()`): no `update`, no sequence, no will, no harm. Step n is due at n / 60 s of the hub's clock everywhere, and every
message says of which step it speaks.

- **Where things are**, thirty times a second, unreliable: one message of 1050 letters at most, six bits a letter (`wire.ts`, `LAYOUT`: how finely each number of `take()` is told). Whole records, never
  differences; a new one twice more in case it was lost and all once a second; near ones first, and what finds no room weighs more the next time.
- **What happens**, reliable, fifteen lists a second at most, each entry with its step: `facts()` that are no longer the same, things made and gone, shots with their chance, what the game has changed in the
  state `build` returned (`mirror.ts`), and everything it says to eyes and ears. For that its code gets a view of the run instead of the run (`telling.ts`): `g.sound.play`, `g.cam.cut`, `g.ui.tell` go
  through it and are told, and no author writes a line. Sentences go as lines of the list with what stands in their blanks.
- **What a guest sees** is the world of a moment ago, as far back as nine messages in ten need plus 50 ms: people (on a curve that has their speed at both ends), doors and loose things lie between two
  records, and what happens waits until that moment has come. Vehicles are carried on to now; one that somebody else moves while our own lens sits in it goes there on a soft spring (`ride.ts`), for a
  lens answers every centimetre. How late somebody's words set off and how long they were on the way are kept apart (`Delay` in `track.ts`): a page that has stood still for a second is not shown late
  for the next ten.
- **Everybody moves himself**, on foot, at the wheel and at the stick, and says where he is and how often he has pressed what. What he wants of the world he asks for (`Wish`): this used, that hit, seen there
  at that moment, and whoever decides looks where it was then. If the rules change something that is his to say, his place, his light, his fear, it is found after the step and sent to him as an order.
- **What he presses waits for where he looked**: it reaches the rules in the step in which his aim of that moment does, so that a game that asks `pressed('use')` and looks along `player.looking()` gets both from the same instant (`g.saw(player, thing)`: was it in his picture then?).
- **The end** is said last: what the state had become goes out before it, then `show()` runs once more with `g.over` set, on every copy and however it ended (only not when the hub itself calls time: its results cover the game at once), and the hub hears of it when the end has been seen (`Session.shows`). Whoever has left wins nothing.
- **What his hands begin**, a blow, a magazine, a throw, a switch (`DEEDS`), is a counted list among his facts, and every copy does it there itself (`Weapons.does`): his body moves, it makes its noise, and
  nothing comes of it. What tyres and flanks of a car do and one cannot see from how it moves, they slip, spin, scrape, goes as switches in its record, and a new dent is heard and seen as the crash it was.
  To find what is still missing let the host's player do a thing once and a guest once, and compare what all copies let see and hear (`shared-guest.test.ts`): that way about thirty gaps came up at once.
- **What a guest says is a claim**, for his page may be anybody's. It is granted if it can be true (`grant` in `core/link.ts`, `Weapons.credible`, `meets`, `throws`): he lives, was given what he shoots with and has fired it,
  is near enough, and a bullet gets there. What he says of himself and of his car is taken in as numbers within their bounds (`credible` of `Player`, `Car`, `Aircraft`), and goes on to the others as this copy's word.
- **A copy that cannot keep up** lets steps go, who is told after a quarter of a second, who decides after one, and `Delay` follows: so nobody falls behind for good.
- **The state of a guest** is made his own before the first word (`apart` in `mirror.ts`): no place that the engine keeps, no object under two names. A list says which of its rows have moved. It waits while the messages are full.
- **A new part of the engine** is told by itself if it says what changes: with `take`/`give` what moves, with `facts`/`learn` what changes seldom, with `tells(g, ...)` what happens once. Better still it is
  worked out on every copy from what is there already, as a race does (`Race.told`). Where will, harm or chance are decided it asks `follows(g)` first.
- Tests: `tests/shared-lab.ts` plays whole rounds with the hub's own code and network on one clock, two to four real sessions in Node; `./gecam hub` with the finished page. A copy that has built another world
  is named there, with what it differs in.

## Words

A game is written in English, and its English text is the key to every other language: games and engine write plain sentences, and nothing about them changes. `tools/lib/lines.mjs`
reads the source, follows every call that shows a text back to where its words come from, and puts them into the head of the page as the block `game-lines`, each under an id that depends on
the text alone, together with those of the engine that this game can show (`core/own-lines.ts`). On the way to the screen, after everything that is worked out from a text and before anything is
measured, `show(kind, text)` finds the line again (`core/tongue.ts`), fills in numbers, names and other lines, and says it in the language of the page. Without a translation, or with a broken
one, that is the English. How long a text stays, its voice, the journal and what a robot does come from the English one: a run is the same in every language. A line with a letter that a font of
ours lacks is set in the device's own from end to end (`fontOf`), and the dot letters of cameras and decoders are made of it as well (`strange` in `ui/rom.ts`), accents out of their own capitals.
What games draw themselves goes through `ui/pen.ts`. Words never stop anything: a line with a {tag} the original does not have, or under a code no browser knows, counts as missing, and a source that
the reader cannot follow gives a hint and a page without the game's own lines. It works in a process of its own with a limit on memory and time (`tools/lib/reader.mjs`), because code that works on
points can lead it in circles, and nothing catches memory that has run out; and every place that shows a text may cost it only so much, so that one it gives up on is named and takes nothing away
from the others. Translations lie beside the game and, for the engine's lines, beside the library, each with the English it was made from (`tools/lib/translate.mjs`); every build puts those that still fit into the page. The three
test languages of `--lang` are made of the same lines and show whether a game is ready.

## Opening it up

`engine/src/index.ts` says what comes from `'gecam'`; every other class comes from its own file, `import { Reader } from 'gecam/ui/reader.ts'`. `g.engine` exposes the systems, the three.js renderer and the `GPUDevice`. A game can pass its own camera
model object, add a compute pass at a named point of the frame, replace a system by registering another under the same name, or
take the canvas over completely.
