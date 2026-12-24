# Making a game with gecam

You describe a world, who is in it and what happens. A camera that exists in that world records it, and the player only ever
sees the recording: a 1994 camcorder, a TV crew, a police dashcam, 16 mm film. Light, lens, tape, microphone and the hand that
holds the camera are simulated, so **you never add a "retro" effect**. You make the place, the people, the light and the game.

This page replaces reading the source. `npx gecam help <topic>` has the exact calls of each part when you need them.

## Start

```
npx gecam new night-walk --like walk      # also: shooter, drive, fly, camera
npx gecam play games/night-walk           # the autopilot plays it: story of the run, nine pictures, errors, speed
npx gecam shot games/night-walk --at 3,20 # pictures at those seconds
npx gecam film games/night-walk --from 5 --to 8   # a strip of frames: does it move right?
npx gecam check games/night-walk          # types and common mistakes, in seconds
npx gecam test games/night-walk           # packs game.html and tries it like a player, with every device
```

Work in this loop: write a first complete version early, `play` it, look at the picture sheet, fix the worst thing, repeat.
`play` tells you whether the autopilot won or lost, what it logged, and shows nine moments. That is your eyes and your tester.

## A whole game

```ts
import { game } from 'gecam';

export default game({
  title: 'THE LAST REEL',
  subtitle: 'Found in a car, Garrett County',
  camera: 'hi8',                       // vhs, hi8, betacam, dashcam, onboard, cctv, film16, film16color
  date: '1994-10-21 23:10',            // clock on the tape; decides sun and moon too
  weather: 'hazy',                     // clear hazy broken overcast rain storm snow fog
  controls: 'walk',                    // walk shooter drive fly camera: full pad, keyboard+mouse and touch controls
  help: ['Find the three reels.', 'It hears you run.'],

  build(g) {
    const woods = g.place.forest({ size: 140, paths: [[[0, 40], [5, 0], [-20, -45]]], clearings: [{ at: [-20, -45], radius: 9 }] });
    const cabin = g.props.add('cabin_forest', { at: [-20, -50], facing: 20 });
    g.player.walk({ at: [0, 40], facing: 0 });
    g.cam.held('hand');
    g.cam.stamp('camcorder');
    g.player.torch = { on: true, battery: 1, drain: 1 / 420 };
    g.ui.gauge('light', () => g.player.torch.battery, { bar: true });
    g.sound.ambience('forest_night');

    const s = { found: 0, reels: [] as any[], hunter: g.people.add('man_heavy_coat', { at: [-60, -60], health: 1e9 }) };
    for (const at of [[12, 18], [-9, -14], [-20, -46]] as [number, number][]) {
      const reel = g.props.add('film_reel', { at });
      s.reels.push(reel);
      g.player.usable(reel, { label: 'Take the reel', use() {
        g.world.remove(reel); s.found++; g.sound.play('tape_insert');
        g.ui.goal(s.found < 3 ? `${3 - s.found} left` : 'Get back to the road');
      } });
    }
    g.ui.goal('Find the three reels');
    g.run(function* () {                // a sequence: yield seconds, a condition, or anything that finishes
      yield () => s.found === 2;
      g.sound.play('branch_snap', { at: [-30, -20], gain: 1.5 });
      g.player.fear = 1;
      s.hunter.follow(g.player, { distance: 1.2 });
    });
    return s;                           // your state, handed to update() and autopilot()
  },

  update(g, s) {
    const d = s.hunter.position.distanceTo(g.player.position);
    if (d < 6) g.cam.glitch(1 - d / 6);
    if (d < 1.4) g.end({ won: false, title: 'THE TAPE ENDS HERE', lines: [`${s.found} of 3 reels`] });
    if (s.found === 3 && g.player.position.z > 38) g.end({ won: true, title: 'YOU MADE IT OUT' });
  },

  autopilot(g, s, pad) {                // plays by pressing the same buttons a player has
    const next = s.reels.find((r) => r.parent);
    if (!next) return void pad.walkTo([0, 42], { run: true });
    if (pad.walkTo(next, { near: 1.4 }) && pad.lookAt(next)) pad.press('interact');
  },
});
```

## Rules of the world

- Metres, seconds, kilograms. Y is up. A place is `[x, z]` (put on the ground) or `[x, y, z]`. North is -Z.
- Headings are degrees clockwise from north: 0 north (-Z), 90 east (+X). `facing` takes a heading or a place to look at.
- `update` runs 60 times per second of game time. Use `g.time`, `g.rng`, `g.after(seconds, fn)`, `g.run(function* () {...})`; never
  `Math.random`, `Date` or `setTimeout`.
- Library ids are plain strings (`g.props.add('sofa_brown')`), found with `npx gecam find <words>`. The packer packs what you name.
- Every call checks what you pass. An error says what was wrong and what to write instead; do that first.
- Everything is a normal three.js object underneath: `import { THREE } from 'gecam'`, build your own mesh, `g.world.add(mesh)`,
  and it is lit, shadowed, reflected, solid and filmed like the rest.

## What you have

| | |
|---|---|
| `g.place` | whole places in one call: forest, house, rowhouse, street, town, expressway, mountain road, race track, airfield, wilderness, ... `help place` |
| `g.props` | single library models, scattering many, photographed flats (posters, signs, facades) |
| `g.people` | people who walk, run, talk with moving lips, look, gesture, sit, aim, flee, fight, fall. `help people` |
| `g.vehicles` | cars, vans, trucks, aircraft; drivers, traffic, chases, races. `help vehicles` |
| `g.player` | on foot, driving or flying; torch, health, fear, things to use |
| `g.weapons`, `g.fx` | guns that feel right; smoke, fire, sparks, glass, rain, marks on walls. `help action` |
| `g.cam` | who holds the camera, zoom, focus, cuts, insets, date stamp, glitches. `help camera` |
| `g.sky`, `g.light` | clock, weather, wind, fog; lamps in lumens and kelvin. `help light` |
| `g.sound` | library sounds heard by the camera's microphone, engines, ambience, voices, music. `help sound` |
| `g.ui` | goal, messages, captions, closed captions, gauges, questions. `help ui` |
| `g.world` | rays, line of sight, ground, paths, things that fall |

Title screen, how-to-play, pause, settings (camera shake, sound, captions, controls, controller extras), results, saving a clip,
prompts for the device in use, phone controls: all there already. Do not build your own.

## Choosing the camera

Decide first **who is filming and why**. It is what makes the game look like footage.

| Whose eyes | Call | Good for |
|---|---|---|
| The player films | `g.cam.held('hand')` (or `'shoulder'`) | horror, home video, reporters |
| Strapped on | `g.cam.held('chest')` / `'head'` with `g.player.walk({ as: 'police_vest' })` | police, soldiers: own arms and gun in frame |
| In a vehicle | `g.cam.mount(car, 'driver')`, `'dash'`, `'roof'`, `'bumper'` | racing, flying, police cars |
| Somebody films the player | `g.cam.film(g.player.person, { style: 'cops' })` | reality TV, documentary, mockumentary |
| On television | `g.cam.trackside(route, car)`, `g.cam.helicopter(car)` | sport, chases |
| Nobody | `g.cam.wall(at, look, { pan: 40 })` | security rooms, burglaries |

`g.cam.cut(() => ...)` is a hard cut: use it between scenes and cameras. `g.cam.inset()` is a second camera in the corner.

## Making it look real

1. **Light it like the time.** Night needs a reason to be visible: one or two hard lamps and darkness behind them. A street lamp is
   7000 lm at 2050 K, a bulb 800 lm at 2700 K, a tube 3000 lm at 4300 K, a camera lamp `g.cam.lamp = true`. Old cameras cannot
   hold bright and dark at once, so let lamps burn out and corners go black.
2. **Put something close to the lens**: a door frame, a shoulder, a dashboard, branches.
3. **Nothing new, clean, straight or empty.** Clutter, stains, things left lying. Real rooms are full.
4. **People are the hardest test.** Keep them doing something, looking at something, partly in shadow, partly out of frame.
5. **Let the camera be human.** Do not cut to perfect angles. Give players a reason to run, turn and lose sight of things.
6. **Less is more frightening, and more believable.** What is heard, or half seen, beats what is shown.

## Making it a game

- Say the goal in the first ten seconds, in a few words: `g.ui.goal('...')`. Always have a way to win **and** a way to lose.
- Something must change every 30 to 60 seconds: a sound, a place, a rule, a person. Let pressure rise.
- First run 5 to 10 minutes. Test the length with `play`.
- Players see through old footage: anything that matters needs light on it, sound from it, or movement.
- Give every action an answer within a tenth of a second: sound, rumble (`g.input.rumble`), movement.
- `g.log('...')` marks what happened, for the report of `play`.

## When something is wrong

- **Too dark**: more lumens, or a lamp nearer; `g.cam.lamp = true`. **Everything grey**: too much light from everywhere; remove lamps.
- **Player stuck or falling**: `g.world.add(mesh, { solid: false })` for decoration; every floor needs a solid mesh.
- **Autopilot stuck**: it walks real paths; print `g.player.position` with `g.log`, and look at the picture sheet.
- **Slow**: `play` prints milliseconds per picture. Hundreds of the same thing belong in `g.props.scatter`, not a loop.
- Anything can be opened up: `g.engine` has the renderer, the GPU device, the ray world and every system;
  `g.engine.use('name', { step(dt) {} })` adds your own system or replaces one.
