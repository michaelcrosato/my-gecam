# Making a game with gecam

You describe a world, who is in it and what happens. A camera that exists in that world records it, and the player only ever
sees the recording: a 1994 camcorder, a TV crew, a police dashcam, 16 mm film. Light, lens, tape, microphone and the hand that
holds the camera are simulated, so **you never add a "retro" effect**. You make the place, the people, the light and the game.

**This page and the help pages replace reading the source**: `engine/src` is 1.5 MB and will cost you more than the whole game. `./gecam help <part>
<part> ...` explains the parts you use, `./gecam help <part> --types` prints every call and option of a part exactly. Wrong calls answer with the right one.

## Start

```
./setup                                   # once: packages, Chrome, and the speech model: without it lines are a murmur, and how long they take is guessed
./gecam new night-walk --like walk        # a complete small game to change: walk, shooter, drive, fly or camera
./gecam play games/night-walk             # the autopilot plays it: story of the run, nine pictures, errors, speed (--log: every event)
./gecam play games/night-walk --runs 8    # eight runs without pictures, in seconds: who wins, how long, and where those stand that do not end
./gecam keys games/night-walk "W 2, look 40, F, wait 1"   # play it yourself: real keys, a picture and what happened for every step; --on goes on from there, menus and results too: Enter, "click Restart"
./gecam shot games/night-walk --at 3,20   # pictures at those seconds; --size 2100x900 or 390x844: in a wide window, on a phone. The picture fills every window. --captions off: without the writing of what is said
./gecam film games/night-walk --from 5 --to 8   # a strip of frames: does it move right?
./gecam play games/night-walk --together 'split-screen co-op'   # two play, a bot for each, if the game names that way
./gecam sound games/night-walk --from 5 --to 20   # what the microphone hears, in words: which lines can be understood, and what was played and nobody hears
./gecam find old sofa, tent, radio        # search the library (without words: all its names); look <id> <id> ... shows pictures
./gecam find slips on ice --kind move --look   # what people can do, in your own words: what one sees, the line of code, film strips of the best four
./gecam person "a stout man of 55, a trucker, in a quilted waistcoat" --id trucker_joe   # somebody new, if nobody of the library fits: eleven minutes, or longer. First ./gecam help person
./gecam look cabin --seed maple           # the plan of a house: rooms, doors, spots with coordinates, what comes with it; look games/<name>: all houses of your game
./gecam check games/night-walk            # types and common mistakes, in seconds
./gecam screens games/night-walk --all     # every page of the menus and all a run shows, on a television and a phone held both ways: few sheets, and a list of what is cut off, overlaps or cannot be pressed
./gecam test games/night-walk             # packs game.html and tries it like a player, with every device; --failed: only what was not right the last time
./gecam speed games/night-walk            # how fast that file is: seconds to load, pictures a second and how low they fall (five minutes)
./gecam package games/night-walk          # for 52in1.com: its folder with page and three pictures; ./gecam hub games/night-walk plays that page as friends do there, in every kind of round (--failed here too)
```

| starter | what it is |
|---|---|
| `walk` | found footage: a camcorder in your hand, a wood at night, something that hears you (the game shown below) |
| `shooter` | a search warrant: shout, read their hands, cuff them; camera on your chest, partner behind you |
| `drive` | duels on Tokyo's expressway, camera beside the driver's head |
| `fly` | mail plane in the mountains, 16 mm film from behind the pilot |
| `camera` | you are the cameraman: a birthday, and what you catch of it counts |

**Work like this**: write a complete first version early, `play` it, open the picture sheet, fix the worst thing, repeat. To look at a
later part without playing up to it, start there: `./gecam shot games/x --at 3 --set scene=house` gives `g.args.scene === 'house'` in `build`. `play` tells
you whether the autopilot won or lost and what happened when; that is your eyes and your tester. Read help pages before
writing, not after. Change starters freely: they are short on purpose.

## A whole game

```ts
import { game } from 'gecam';

export default game({
  title: 'THE LAST REEL',
  subtitle: 'Found in a car, Garrett County',
  camera: 'hi8',                       // vhs hi8 betacam dashcam onboard cctv film16 film16color
  // faces: 'shown',                   // the tape hides faces, as television did with people it had not asked: 'blocks' by itself, or 'soft' 'dot' 'bar'. A report shows them
  date: '1994-10-21 23:10',            // clock on the tape; decides sun, moon and season (where: [latitude, longitude] says for which place)
  weather: 'hazy',                     // clear hazy broken overcast rain storm snow fog
  controls: 'walk',                    // walk shooter drive fly camera: finished controls for pad, keyboard + mouse and touch. none: only watched
  help: ['Find the three reels.', 'It hears you run, and it sees your light.', 'When it comes: light out, step aside, keep low, wait.'],
  hub: { about: 'Three reels in a wood at night, and something that hears you.' },   // friends play it side by side on 52in1.com and see each other as ghosts: that is all it takes
  words: {                             // for whoever translates it: tone, who talks to whom, jokes explained; the game itself is written in English
    brief: 'Found footage, short and dry, meant to frighten. Somebody nobody ever sees, a man or a woman, is alone in a wood at night with a camcorder. "It" is a creature without a name.',
    names: ['Garrett County'],         // people, places, invented things
  },

  build(g) {                           // make the world; what you return is your state
    g.place.forest({ size: 150, paths: [[[0, 45], [6, 5], [-20, -45]]], clearings: [{ at: [-20, -45], radius: 9 }] });
    g.place.cabin({ at: [-20, -56], facing: 180 });
    g.player.walk({ at: [0, 44], facing: 0 });
    g.player.torch = { on: true, battery: 1, drain: 1 / 480, at: 'camera' };
    g.cam.held('hand'); g.cam.stamp('camcorder');
    g.ui.gauge('light', () => g.player.torch.battery, { bar: true });
    g.sound.ambience('forest_night');
    g.sky.moonlight = 20;              // with the light out one still makes out trunks against the sky; 9 without this line, 1 is nature: black
    g.ui.goal('Find the three reels');

    const hunt = g.people.add('creature_tall', { at: [-60, -60] }).stalk(g.player, { patience: 0.7, rest: 30 });   // comes from tree to tree, stands still when you look
    const s = { found: 0, hide: 0, hunt, reels: [[12, 18], [-9, -14], [-20, -44]].map(([x, z]) => g.props.add('film_reel', { at: [x, z] })) };
    for (const reel of s.reels) g.player.usable(reel, { label: 'Take the reel', use() {
      g.world.remove(reel); s.found++; g.sound.play('tape_insert'); g.log('reel', s.found);
      g.ui.goal(s.found < 3 ? `${3 - s.found} left` : 'Back the way you came');
    } });
    hunt.on('caught', () => g.end({ won: false, title: 'THE TAPE ENDS HERE', lines: [`${s.found} of 3 reels`] }));
    g.run(function* () {               // a sequence: yield seconds, a condition, or anything that finishes
      yield () => s.found === 1; g.sound.play('branch_snap', { at: [-30, -20], gain: 1.5 }); g.player.fear = 0.7;
      yield () => s.found === 3; g.sound.play('creature_scream', { at: [-20, -70] });
    });
    return s;
  },

  update(g, s) {                       // rules, 60 times a second
    if (s.hunt.distance < 8) g.cam.glitch(1 - s.hunt.distance / 8);
    if (s.found === 3 && g.player.position.z > 41) g.end({ won: true, title: 'YOU MADE IT OUT' });
    g.standing(s.found, 'reels');      // how far one is: what counts beside the others there
  },

  autopilot(g, s, pad) {               // plays with the same buttons a player has: title screen, tests and `play` use it
    if (s.hunt.state === 'hunts' || (g.time < s.hide && s.hunt.distance < 14)) s.hide = Math.max(s.hide, g.time + 3);
    const hide = g.time < s.hide, next = s.reels.find((r) => r.parent);
    if (g.player.torch.on === hide) pad.press('light');
    if (hide) { pad.set('crouch', true); if (s.hunt.state === 'hunts' && s.hunt.distance > 5) pad.vector('move', 1, 0); return; }
    if (!next) return void pad.walkTo([0, 44], { run: true });
    if (pad.walkTo(next, { near: 1.3 }) && pad.lookAt(next)) pad.press('interact');
  },
});
```

## Rules of the world

- Metres, seconds, kilograms. Y is up, north is -Z. A place is `[x, z]` (on the lowest floor there with room to stand; under a tent or a table give the height) or `[x, y, z]` or a Vector3.
- Headings are degrees clockwise from north: 0 north (-Z), 90 east (+X), 180 south. `facing` takes a heading or a place to look at.
- `update` runs 60 times per second of game time. Time is `g.time`, chance is `g.rng.range(a, b)`, `g.rng.pick(list)`, `g.rng.chance(0.3)`;
  later is `g.after(seconds, fn)`, `g.every(seconds, fn)`, `g.run(function* () {...})`. Never `Math.random`, `Date`, `setTimeout`.
- Library ids are plain strings in your source (`g.props.add('sofa_brown')`), or in a JSON file it imports: that is how the packer knows what to pack.
- Write plain English where it is shown, in whole sentences; numbers and names may stand in `${}`. Two things that are counted are two sentences, or
  have a comma between them. `words: { brief, names }` is all a translator needs from you, and `check` says what is missing. Other languages come last,
  when every text is final, and only if somebody asks for them: `./gecam translate games/<name>`. The engine's own lines are shared by all games; it says if they are missing. Give each language to one translator who reads the whole game first
  and looks at it afterwards (`./gecam screens games/<name> --all --lang ja`), then to a second reader who knows only the result: here that one still found thirty to sixty lines in each.
- Every call checks what you pass. An error says what was wrong, what to write instead, and in which line. Do that first.
- Underneath everything is three.js: `import { THREE } from 'gecam'`, build a mesh, `g.world.add(mesh, { at: [3, 0, 2] })`, and it is lit,
  shadowed, reflected, solid and filmed like the rest.

## What you have

| part | what it does | help |
|---|---|---|
| `g` | time, sequences, chance, checkpoints, values kept between visits; the autopilot's pad | `game` |
| `together` | two to four at one device, in one picture or with a camera and a tape each: seats, menus, results are there. On 52in1.com the same game is then also one world for friends at their own devices | `together` `shared-world` |
| `hub` `challenges` `clips` | rounds with friends on 52in1.com, short challenges out of the middle of your game, the scenes of the title screen | `hub` |
| `tune` | the few numbers that decide how it feels: sliders in the dev mode of the pause menu, `--tune patience=0.4` | `game` |
| `g.place` | whole places in one call: `house rowhouse cabin rooms shop diner office warehouse street town desertTown gardenCentre` | `buildings` |
| | `forest wilderness countryside desert shore park`, photographed backdrops | `nature` |
| | `expressway mountainRoad raceTrack highway countryRoad airfield` | `roads` |
| `g.people` | people who walk, talk with lips and voice, give interviews, look, sit, open doors, get into cars; crowds; creatures | `people` |
| | twelve hundred movements, alone, in pairs and with things, found in your own words: `./gecam find somebody comforts a friend --kind move --look` | `moves` |
| | fights, squads, the wounded; police work: orders, arrests, escorts; something that hunts in the dark | `conflict` |
| `g.vehicles` | cars, vans, trucks, police, motorcycles; drivers, traffic, chases, races | `vehicles` |
| | aircraft and helicopters | `flight` |
| | the open sea, boats, whatever floats | `boats` |
| `g.player` | on foot, driving, flying, or both: `controls: ['shooter', 'drive']` and `g.player.boards(car)`; torch, health, fear, things to use | `action` |
| `g.weapons` `g.fx` | guns, blasts; smoke, fire, sparks, glass, rain on the lens, marks | `action` |
| `g.cam` | who holds the camera; zoom, focus, cuts, second picture, date stamp, glitches | `camera` |
| `g.sky` `g.light` | clock, weather, wind, fog; lamps in lumens and kelvin | `light` |
| `g.sound` | sounds in the world heard by the camera's microphone, engines, ambience, voices, music | `sound` |
| `g.ui` | goal, messages, captions, readings, questions, race graphics, letters and notes to read | `ui` |
| `g.input` | rumble, your own actions, triggers and light bar of the DualSense | `input` |
| `g.world` `g.props` | your own meshes, single library models, rays, line of sight, paths, falling things | `world` |

Title screen that plays itself, how to play, pause, settings, results, saving a clip, prompts for the device in use, phone controls:
all there. Do not build your own. Where their look will not do, `screens` in game() draws title, pause and results your way: `./gecam help ui`.

## Choosing the camera

Decide first **who is filming and why**. It is what makes the game look like footage.

| Whose eyes | Call | Good for |
|---|---|---|
| The player films | `g.cam.held('hand')` (or `'shoulder'`) | horror, home video, reporters |
| Strapped on | `g.player.walk({ as: 'police_patrol' }); g.cam.held('chest')` or `'head'` | police, soldiers: own arms and gun in frame, in the sleeves of the figure |
| In a vehicle | `g.cam.mount(car, 'driver')`, `'dash'`, `'rear'`, `'bumper'`, `'shoulder'` | racing, flying, police cars |
| Somebody films the player | `g.cam.film(g.player.person, { style: 'documentary' })`; also cops, news, home, sports, sneak | reality TV, mockumentary |
| On television | `g.cam.trackside(track.route, car)`, `g.cam.helicopter(car)` | sport, chases |
| Nobody | `g.cam.wall(at, look, { pan: 40 })` | security rooms, burglaries |

Whoever films is a person: they come late, close in on who talks, swing over to who answers, lose people and find them again.
`g.cam.attend(thing)` points something out to them, `film([dale, norm])` keeps two in one picture, another `side` sends them round. Filmed from outside, the player steers as seen in the picture
(up is away from the lens), and `g.cam.shot(person).score` tells how good the picture is.
`g.cam.cut(() => ...)` is a hard cut: use it between scenes and cameras. `g.cam.inset({ corner: 'bl' })` is a second camera in the corner.

## Making it look real

1. **Give the light a reason.** By day: one window, one side in shade. By night: one or two hard lamps and darkness behind them. Old
   cameras cannot hold bright and dark at once: let lamps and windows burn out, let corners go black.
2. **Put something close to the lens**: a door frame, a shoulder, a dashboard, branches.
3. **Nothing new, clean, straight or empty.** Real rooms are full, real streets are dirty.
4. **People pass for real, and they stay the hardest test.** The tape hides the faces of those nobody has asked (police, a chase, found footage): stance, clothes, hands and voice say who they are. Show them where people
   would have agreed: `faces: 'shown', captions: false` for a report or an interview, `signed: true` for the one who tells his story. Whoever `find` calls made from photographs holds up near. Keep them busy: holding, looking at, talking to, partly out of frame.
5. **Less is more frightening, and more believable.** What is heard, or half seen, beats what is shown.

## Making it a game

- Say the goal in the first ten seconds, in a few words: `g.ui.goal('...')`. Goals, tips and prompts are written into the picture one at a time, so keep urgent ones short. Always a way to win **and** a way to lose.
- Something must change every 30 to 60 seconds: a sound, a place, a rule, a person. Let pressure rise, then let go, then more.
- The title screen steps aside and shows your autopilot playing: its first half minute is the trailer. Start with a picture worth seeing.
- Longer than five minutes? `g.checkpoint('Moose Bar', { strip: 2 })` lets players go on from there after a loss; `build` finds the data in `g.from`. `resume(g, s)` in game()
  gives the same for any moment, and whoever closes the page goes on where he was. `g.end({ ..., hold: 6 })`: how long the end is seen before the results. What you paint or work out once and for all: `g.once('sign', () => ...)`.
- Two at one screen make many games better: `together: 'split-screen co-op 2'` in game(), then ask `g.players` where you asked `g.player`. Friends online get it too: what `update` does to eyes and ears then belongs into `show`, and what all must know into the state (`./gecam help shared-world`).
- A first run of 5 to 10 minutes. `play` shows the length for somebody who knows the way: a new player takes two to three times that.
- Players see through old footage: anything that matters needs light on it, sound from it, or movement.
- Put somebody somewhere else, or take a thing away, only where nobody can see it: `yield () => !g.cam.maySee(dale)`, or `g.world.point([x, z])` for a place. Wide windows show more to the sides than the pictures of `shot` do.
- Give every action an answer within a tenth of a second: sound, `g.input.rumble`, movement.
- Write people's lines like people talk: short, unfinished, about something else than the plot.
- `seed: 'each run'` in game() makes every try another run: another house, other people behind the doors. The first is always the same; `play --runs 8` plays the first eight.
  A place with a word of its own, `g.place.house({ seed: 'maple' })`, stays one house for ever and makes game.html smaller. The title screen plays run after run: what your autopilot must find, look up in the place (`house.spots`), not in your memory.
- `g.log('...')` marks what happened, for the report of `play`.

## When something is wrong

- **Too dark**: more lumens, a lamp nearer, `g.cam.lamp = true`. **Everything grey**: light from everywhere; take lamps away.
- **Player stuck or falling**: `{ solid: false }` for decoration; every floor of your own needs a solid mesh.
- **Autopilot stuck**: `play` gives it up after a minute and a half and says where he stands, what he is at and what bars his way.
- **Slow**: `play` prints milliseconds per picture. Hundreds of the same thing belong in `g.props.scatter`, many people in a crowd; what your own meshes cost: `./gecam help light`.
- **Anything can be opened up**: `g.engine` has the renderer, the GPU device, the ray world and every system;
  `g.engine.use('name', { step(dt) {} }, 3.5)` adds a system of your own or replaces one; the number is its place in the order:
  `game` (your `update`) 0, `sky` 1, `player` 2, `people` 3, `vehicles` 4, `world` 5, `weapons` 6, `fx` 7, `cam` 8, `sound` 9, `ui` 10.

## Done

`./gecam test games/<name>` must say "Ready to ship", and `screens --all` find nothing you did not mean. The finished file is `games/<name>/game.html` (`./gecam build games/<name> --out <file>`
puts it elsewhere). One file, opens from disk, no network. Keep the small file `id` beside your game: players' saves hang on it. The autopilot knows your game; a stranger does not: play the first minute
with `keys` and do only what the screen tells you. Is it clear what to press, does the middle surprise, would you show it to a stranger? Where a player has to guess or to judge (who lies, what opens the safe), you know the
answer: give another agent only what a player sees and hears up to there, and ask what it would do and how sure it is. Five minutes, and it finds what a hundred runs do not.
