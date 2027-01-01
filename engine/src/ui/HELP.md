# g.ui - what is written on the screen

Two layers. **In the picture** (stamps, captions, speech, readings, boards, and on televisions and desks also goal, tips and prompts) goes through the tape and is in saved clips. **Over the picture**
(questions, all screens, and on phones goal, tips and prompts, for the thumbs) stays sharp and is not. Title, how to play, pause, settings (camera shake down to 0 %, soft flashes, brightness, captions off / on / large, detail, full screen, volumes, buttons), results, credits and the phone layout are there already: do not build your own. An empty text means nothing in all calls, the same as null. Everything is plain English and stays so; `./gecam check` says which text a translator could not find one day, and
`./gecam screens games/x --lang en-XA` shows it: a word without accents is not in the list, a bracket without its other half is cut off. The title card gives way to the
running demo after a few seconds, with everything your game writes: let the autopilot begin with something worth watching.

```ts
g.ui.goal('Find the three reels');                    // under 60 letters; shown a while when it changes and again in the pause menu
g.ui.tell('Hold {crouch} to hide', { title: 'Tip' }); // {action} becomes the player's own button, key or touch picture; one way of it: {throttle+} {stick.back}
g.ui.offer('interact', 'Next scene');                  // every step while it is possible: the button and what it does now; a door or a drawer beside it waits as long; on a phone a button that pops up, even where the others step aside for a scene
g.ui.banner('WRECK AHEAD - GO LOW', { color: 'red' }); // big and short, at the top or right below what stands there, letters only, no {buttons}; ' - ' starts a new row
g.ui.caption('Sgt. Ray Moss', 'Patrol, 3rd district'); // name or place, in the style of the programme; can be waited for
g.ui.subtitle('Did you hear that?', { who: 'Owen' }); // closed captions; person.say() does this by itself
g.ui.gauge('battery', () => g.player.torch.battery, { warn: (v) => v < 0.2 });
g.ui.gauge('rounds', () => g.weapons.current?.rounds ?? 0, { label: 'RDS', warn: (v) => v < 4 });
g.ui.gauge('gap', () => metres, { range: [-180, 180] }); // a bar with two sides: 0 is marked, each half has its own shade
g.run(function* () {
  const pick = g.ui.ask('Open the door?', { open: 'Open it', leave: 'Leave' }, { seconds: 8 });
  yield pick;                                         // pick.value: 'open', 'leave', or null when the time ran out
  yield g.ui.note('It sees the LAMP. Turn it off.', { title: 'Sam -', by: 'Nell' }); // found and read: paper in front of the lens; done when put away, also with the button that brought it up
  yield g.ui.listen(june.say('I was born in this house.'));                          // an opening in which he can only listen: Enter, Space, Cross or a tap ends the line
});
```

| call | options and defaults |
|---|---|
| `goal(text)`, `tell(text, o)` | `seconds` (by length), `title`. In the picture in the letters of the machine: camcorder display, lower third, race graphics, film subtitle. **One at a time**: the goal, then the tips as they came; what is up makes room for the next once it can have been read (12 letters 1.5 s, 60 letters 4 s), so say what is urgent in few words. Never over somebody close to the camera if there is a place beside him. What is too long for the free part of the picture (in a player's 4:3 from about 140 letters on) comes in pieces. The same text again while it is up only keeps it longer, and the same goal again shows nothing: remind him with `tell`. A tip that had to make room comes back for the rest of its time: `g.ui.tell('')` takes away what is no longer true |
| `banner(text, o)` | `color` red, yellow, green, blue, white (yellow), `seconds` (about 3); `null` takes it away |
| `caption(title, sub, o)` | `style` news, cops, documentary, race, home, network (follows the game's), `seconds` (about 4) |
| `subtitle(text, o)` | `who` (named only when viewers cannot see who speaks), `seconds` = length of the voice. Directions like `[whisper]` are left out. A noise in writing: `noise: true`, and `who` is where it comes from ('Upstairs'), named every time. Style `film` prints subtitles instead: without `who` it is a narrator, in italics |
| `gauge(id, read, o)` | three at most; `null` removes. While the reading is `''` or `null` it is gone, label and all. `battery`, `light`, `tape` have a picture. 0..1 with `bar: true` draws a bar, `range: [0, 200]` gives it other ends. With 0 between them, or a middle of your own (`[60, 90, 120]`), it has two sides and a pointer; `label`; `side: 'right'` where a mirror is at the left; `warn` blinks; `flash: 3`: when the value jumps by 3 or more, "+8%" stands beside it for two seconds (-3 where less is better) |
| `ask(question, answers, o)` | 1 to 6 answers `{ id: 'text' }`; `seconds`. The player's own controls rest meanwhile. An autopilot gets the first answer unless it calls `g.ui.answer('leave')` |
| `note(text, o)` | `kind` diary, letter, form (typed, `title` is its heading), postcard (`title` is the address, `' - '` a new row), label; `title`, `by` signs it, `hand: false` types it, `draw: (c, w, h) => {}` sketches below the text with the same pen, a map for example. A sheet holds about 270 letters, 180 with title and name; above a drawing 120, or 60 with title and name: with more the drawing gets a sheet of its own (366 x 330). Long titles take several rows. The world and `g.time` stand still unless `pause: false` (the reading still counts in `--at` of `shot`), but never in a round or a challenge of 52in1; the controls rest either way |

**Look**: title, results, captions, banner and board share one, picked from camera and controls. Choose with `style` in game(): `tape` cassette label (hi8, vhs) - `evidence` police label
(dashcam, cctv, shooter) - `race` Japanese street-race video (onboard, drive) - `film` documentary (film16, film16color) - `station` local television, `station: '6'` (betacam) -
`network` American sports of the 1980s, `station: 'CTN'` (betacam with drive). Results: `g.end({ won: true, title: 'You got out', lines: ['4 of 5 found'] })`, four lines; `{grip}` in one is the player's button. With `score:
1240` (and three lines) the best so far stands below, or NEW BEST. After a loss they offer "From Moose Bar" after `g.checkpoint('Moose Bar')`.

**Pages of your own**, where the ready-made look will not do. Rows, focus, every device and the way back stay the engine's; you draw on the whole window, sharp, in the units of `g.ui.draw`, and `p.free` is the largest part that none of its rows cover, in every shape (`p.menu` is where they stand).
```ts
screens: {                                               // in game(), below build
  title(c, p) { write(c, 'DEAD LINE', p.free.left, p.free.top + 80, { size: 80, face: 'film', width: p.free.right - p.free.left }); return true; },   // in place of the title card; true: it moves with p.time, draw it for every picture
  pause(c, p, g, s) { write(c, `Door ${s.door} of 5`, p.free.left, p.free.top + 40); },   // beside the rows of the pause, in place of its heading and the goal
  results(c, p) { write(c, p.end!.title, p.free.left, p.free.top + 60); },     // p.end: won, title, lines, score, best, record, players
  behind: { args: { shot: 'poster' } },                  // what is seen behind the title first: g.args.shot in build, none of the clips
  rows: { pause: {                                       // more rows, also in `title` and `results`: label 26 letters, or a function that gives one or null
    map: { label: 'The map', draw(c, p, g, s) { c.fillRect(0, 0, p.width, p.height); } },        // a page you draw; read: ['Lines', 'to read'] is one to read
    act: { label: 'This act again', sure: true, go: (g, s) => ({ from: { act: s.act } }) },       // begins a new run with that in g.from; without it the game goes on
  } },
},
```

**Date stamps** belong to the camera: `g.cam.stamp('camcorder')` REC, counter and date; `'dashcam'` big clock with M and L; `'cctv'` camera name and date, `lines: () => ['CAM 03
LOBBY']`; `'bodycam'` one line, `lines: () => ['UNIT 2217']`. `corner: 'tl' | 'tr' | 'bl' | 'br'`.

**Racing**, asked ten times a second; leave out what you do not need. Your row stays visible in a long list; Japanese text is fine.
```ts
const race = g.vehicles.race(track, { cars, laps: 30 });  g.ui.race(() => race.board(car), { look: 'network' });   // it has everything ready; or by hand:
g.ui.race(() => ({ lap: [171, 200], position: [16, 22], time: '1:42.7', speed: car.kmh, flag: 'yellow',   // green yellow white red chequered
  rows: order.map((c, i) => ({ place: i + 1, number: c.no, name: c.name, gap: c.gap, you: c === car })) }));
g.ui.race(() => ({ replay: true }));                  // slow motion: only the word REPLAY. g.ui.race(null) takes the board away
g.ui.caption('#43 Dale Rainey', 'Cedar Gap, Tennessee', { style: 'network' });   // the car's number gets a box of its own
```
`look` `race` (laps done, km/h) or `network` (laps to go, mph; TIRES and FUEL as gauges); by itself it follows `style`.

**Your own drawing**, before the tape. Windows have every shape, so ask for all of the picture and stay inside its edges:
```ts
import { write } from 'gecam';
g.ui.draw((c, time, p) => { write(c, 'WIND 14', p.left, p.bottom - 90, { color: '#f6d31f', face: 'network' }); write(c, '5:10 PM', p.right, p.top + 30, { align: 'right' }); }, { whole: true, every: 0.1 });
```
Units are square and one line high: `p.width` x `p.height` is 640 x 480 at 4:3, 853 x 480 at 16:9, 377 x 816 on a phone held upright. Between `p.left`, `p.right`, `p.top` and `p.bottom` (40, 600, 32,
446 at 4:3) things are read well, clear of notch and thumbs. `c.fillRect(0, 0, p.width, p.height)` covers everything. Without `whole` you get 720 x 480 narrow samples: `c.scale(1.125, 1)`, then 640 x 480.
They are the middle of a wide picture, and on an upright one all you draw is moved to the side it stands on as one piece.
`every` (seconds) keeps the last drawing in between; without it every picture costs 1 to 2 ms. `sharp: true` instead of `whole`: the same units, but it lies before the picture as sharp as the screen is, for a map, a meter, small letters; not on saved clips.
Several on a divided screen have one each: `g.players.forEach((p) => p.ui.draw(...))`. `write(c, text, x, y, o)` gives back the width it took: `x += write(...) + 8`. `write(c, 'Hold {interact} to climb', 60, 400)` shows the player's own button, as in all texts. `size` 28,
`face` broadcast network race gothic (Japanese) hand typewriter film, `color`, `align` left center right, `width` at most, `edge` shadow ring none. Also from 'gecam': `FACE` (font
families), `fit`, `shadowText`, `ringText`, `thinText`, and `romText(c, { rom: DISPLAY, dx: 1.6, dy: 2 }, 'REC', x, y)` for camera lettering (DISPLAY, DECODER, MATRIX); all give back
their width. Under size 22, or strokes under 3 units, nothing survives the tape. `write`, `fillText` and `measureText` take English words as well and draw and measure what the player reads:
put the next word behind the width you get back, not where it ends in English. What stands on a thing in the picture (chalk on a slate, code) is no line for them: draw it in `sign(() => { ... })`.

**Room.** Nothing written covers anything else: readings, boards, names, speech, banners, prompts and messages go round each other, round a second picture and round what you draw yourself (looked at four
times a second; more than 40 % of the picture is taken for scenery); the camera's date moves to another corner for it, unless you gave it one with `corner`. The camcorder's date is 228 x 80, REC 145 x 80.
Where there is room: `const at = g.ui.room(280, 90, 'bl')` while drawing, then draw from `at.x`, `at.y`; it can be null, on a phone also because your drawing is too wide for it. Leave the lower third to
names and speech; on a phone held upright a driver has speech in the sky, above the horizon. Where not everything fits, the running order waits first, then a name's second line, readings,
the name, the board; a message comes when there is a place for it (on a phone it waits up to two seconds, and a goal three, rather than lie on a face), and stays there until it goes. Goal and tips told before a talk (`g.player.frozen`, somebody right in front of him) wait until he is free
again; what you tell him in it is shown.

**Phones**: the controls lie on the picture, upright in its lower third, held sideways at both sides, and everything written keeps clear of them. They follow from `controls` and from what your game reads. Buttons you add or describe in `actions`, and `gadget`, come first, and `./gecam test` names those for which six places were not enough; `pad: null, keys: null` takes an action
away everywhere, also from the lists of buttons. A flick sideways throws goal, tips and what is said out of the picture. Jump shows only after `g.player.walk({ jump: true })`, Grenade only while he carries one. Things to use pop up next to the thumb, cars accelerate by themselves. For shooting, say who the enemies are, or thumbs have to pull the trigger: `g.ui.targets(() =>
suspects.filter((p) => p.alive))`. Never put bystanders in that list.

**Also**: `g.ui.voice` is how loud the player is at the microphone, 0..1. It comes through 52in1 alone, once he has allowed it there for all games, and is 0 everywhere else: a game must work without. Reading it adds the switch to Settings.
Mistakes people make: long goals (nobody reads while running), a `tell` for what a prompt says, `gauge(id, value)` without a function, `caption` for speech, `pick.value` before `yield pick`.
