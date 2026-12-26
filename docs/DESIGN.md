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
  controls: 'walk',                   // genre bindings: walk, shoot, drive, fly, film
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

- library ids that stand as plain strings in the source, with what they need themselves;
- what a whole run of the autopilot used, and a moment from each checkpoint it came by;
- the kit of every place that has no `seed` of its own (it is another place in another run); a place with a seed gives only what it used.
  Streets have a kit for every kind (`place:street:suburb`) and a smaller one without houses to enter (`place:street:suburb:fronts`); homes have one for abandoned
  ones and one without garden or street (`engine/src/place/buildings/kits.ts`). The test run notes which it was, and `kitsFor` adds what the other calls in the source
  name, because a player goes where the autopilot did not. If a call works its kind out, every kind counts that stands in the source as a word; what cannot be told
  takes the whole kit;
- noises nobody can plan: ground nobody walked on, falls, weather that turns (`mayHappen`).

Engine parts the game neither names nor touches are left out (`bundle.mjs`); those that others reach for by themselves always stay. `./gecam test`
then plays the packed file itself with the seeds of its title screen, so a missing piece shows there and not at a player's.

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
 our compute  direct light with traced shadows, bounced light, reflections, fog, denoise   (engine/src/light)
 three.js     glass, smoke, rain and other see-through things, lit from the same light     (engine/src/render)
 our compute  lens -> shutter -> sensor -> electronics -> tape or film -> playback         (engine/src/camera)
 canvas       4:3 picture, black around it
sound: sources -> distance, walls, room -> microphone -> gain control -> tape -> speakers  (engine/src/sound)
```

Everything that makes, blocks or bounces light is an ordinary three.js mesh in `g.scene`; the engine converts materials and
builds the ray structures by itself. A game that adds its own mesh, with its own geometry, gets lit, shadowed, reflected,
collided with and filmed like everything else.

The sky is physical (air, haze, ozone); its six colour numbers are fitted to a calculation over the whole spectrum, because the usual samples at
three wavelengths make every dusk violet. Its clouds are a lit volume (`light/clouds.ts`); a closed deck takes its light from above, not from a low sun. They are marched twice: coarsely into the
512 x 256 map that lights the world and shows in reflections, and per pixel at half size for what the lens sees directly, so they stay
sharp through a long zoom.

Two questions sound alike and have different answers. `g.world.sees(a, b)` asks what is **solid** (bullets, minds, footing).
`g.engine.clear(a, b)` asks what is **drawn**, exact to the triangle, by walking the ray tracer's own trees in main memory; cameras that
look for a place use it, because a noise barrier or a tower block beside a road need not be solid. It is null on phones.

A `View` owns everything one camera needs (G-buffer, light history, recorder), so inset pictures, monitors in a control room and
a second cameraman are just more views.

## Parts and what they promise

| Folder in `engine/src` | `g.` | Promise |
|---|---|---|
| `core/` | `g` | Clock, fixed step, scripts, seeded random, errors, settings, title / pause / results flow, attract mode, clip recorder |
| `gpu/` | - | Raw WebGPU helpers |
| `render/` | `g.scene` | Scene sync, G-buffer, materials, instancing, decals, see-through layer, quality scaling |
| `light/` | `g.light` | Ray structures, lamps, sun and sky light, bounce, reflections, fog |
| `camera/` | `g.cam` | Camera models, electronics, holders (hand, shoulder, chest, head, dash, tripod, wall, helicopter, a person filming), captions and date stamp, insets, cuts |
| `world/` | `g.world`, `g.place`, `g.props`, `g.sky` | Ground, collision and rays on the CPU, paths for walkers, placing library models, generated places, weather and time |
| `people/` | `g.people` | Library people: walk, run, look, talk with lip-sync, gesture, sit, aim, fall; simple minds |
| `vehicles/` | `g.vehicles` | Cars, aircraft: driving models, drivers, traffic, races, cockpits, lamps, engine sound |
| `action/` | `g.player`, `g.weapons`, `g.fx` | The player's body, using things, weapons, damage, smoke, fire, sparks, glass, rain |
| `input/` | `g.input` | Actions over pad, keyboard + mouse and touch; prompts; DualSense extras; virtual pad for autopilots |
| `ui/` | `g.ui` | On-screen display burned into the picture, subtitles, menus shared by all devices, the phone layout |
| `sound/` | `g.sound` | Library sounds in space, engines, voices, room acoustics, microphone and tape |
| `hub/` | `g.round`, `g.standing`, `g.challenge` | Rounds with others on 52in1.com: clock, ghosts, challenges, what counts; the scenes of the title; what the head of a finished page says of its game |

`tools/` holds the command line (`gecam new|find|look|help|check|shot|film|play|keys|sound|screens|voices|build|test|package|hub`), `library/` the assets with
`index.json`, `games/` the games, `tests/` the engine's tests.

## Places side by side

A generated place that brings its own ground reports its yard with `g.world.claim(new Claim(...))` (`world/claims.ts`). Nature yields to
it, whichever was built first: its land is level at the yard and lies below it, nothing grows there, and the hills at a wood's rim do not
bury the neighbour's meadow (`Ground.beside`, `yields()` in `place/nature`). A new kind of place needs only the one line with `claim`.

## Who is playing

`g.demo` is true on the title screen only; `g.auto` whenever the autopilot has the controls, so also in `gecam play`, `shot`, `film` and in
tests. Checkpoints (`g.checkpoint(name, data)`) live in the session; the run that starts from one finds the data in `g.from`.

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
a second a moment late is a car length and more. Ghosts take part in nothing: no rule, no ray, no shadow, no sound. `hub/` knows nothing of the network but the hub's own client (`tools/hub/session.js`,
never edited), and is tested with the hub's own code on one virtual clock (`tests/hub-lab.ts`).

One world for all of them is another matter. It has a place to go: another player is a `VirtualSource` (`input/input.ts`), as the autopilot and the touch screen are, that feeds actions into
a second person or car, and the game itself need not know where they come from. What it takes: controls that travel as small numbers for each step, one side that decides, `Saved`-like snapshots
of a run to correct the others, and no game rule that asks for "the player" where it means "a player".

## Opening it up

Every class is exported. `g.engine` exposes the systems, the three.js renderer and the `GPUDevice`. A game can pass its own camera
model object, add a compute pass at a named point of the frame, replace a system by registering another under the same name, or
take the canvas over completely.
