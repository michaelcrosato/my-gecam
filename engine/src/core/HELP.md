# The game object, sequences, the autopilot

**The file** `games/<name>/game.ts` exports `game({ title, camera, date, controls, build, update, autopilot })`. `controls: ['walk', 'drive']` if he also drives a car or steers a boat, `['walk', 'fly']` if he also flies (`help input`). More options: `subtitle`, `where: [61, -153]`
(sun and seasons), `weather`, `help: [...]` (two or three lines), `style` (`'tape'` `'evidence'` `'race'` `'film'` `'station'` `'network'`: titles and captions),
`station: '6'`, `captions: false` (what people say is not written into the picture, unless the player switches it on), `credits: [...]`, `seed: 'each run'` (every try is another run; without it all are the same), `assets: [...]` (library ids that are not written as plain strings), `peopleDetail: 0.7` (130 kB less in the finished page for each person made of blobs; no tape camera shows it), `actions: { whistle: { type: 'button', pad: 'down', keys: 'J', label: 'Whistle' } }`.

**A scene that is only watched**, an interview, a commercial: `controls: 'none'`. Nobody stands in it whom a car could run over, nothing lies on a phone's picture, there is no `autopilot` to write, 52in1 deals no rounds of it; pause,
settings and "Watch again" are there as always. Say in `build` who films (`help cam`), tell it in one `g.run(function* () { ... })`, and end it with `g.end()` or `g.end({ title: 'POST AND ALL' })`.

**A big world** can be built piece by piece: write `*build(g)` instead of `build(g)` and say `yield;` after each big `g.place...` call. The page breathes there, so that the loading screen and
other pages of the same browser go on. What you return is still your state. No time goes by meanwhile: a `yield` in there waits for nothing, that is what `g.run` is for.

**Words** Write plain English everywhere, whole sentences, numbers and names in `${}`: `` `${n} of 5 found` ``. The game stays in English; the tools collect its texts into a list in the finished page, for
whoever translates it one day. They cannot know what `words` in game() tells: `words: { brief: 'what the game is, its tone, who talks and how, the player a man or a woman, jokes explained', names: ['Owen',
'Elk Hollow'], notes: { Strike: 'a button: he hits', 'GOAL {limit} m': 'so far ahead one has to get' } }`; a blank has the name it has in the list. `./gecam check` says what is
missing and where; `shot`, `play` and `screens` with `--lang en-XA` show every word that is in the list with accents. Two things that are counted are two texts, or stand with a comma between them. Lists go
together with commas, signs or new rows, `` `Not cleared: ${rooms.join(', ')}` ``, never with words (`join(' and ')`): nobody can take that apart again. A text the tools cannot follow gets into the list by
its note: `notes: { 'The whole text': 'where it stands' }`. What no note fits, the check goes on naming, as a remark. For a correct plural or a line for none:
```ts
g.ui.goal(g.line({ zero: 'No reels left', one: '{count} reel left', other: '{count} reels left' }, { count: n }));   // plain English, goes wherever a text goes
g.clock(16 * 60 + 35)                    // '4:35 PM', and on the screen every language shows it its own way
```

**Time**
```ts
g.time                                   // seconds since the run began; stands still while paused
g.after(3, () => { ... });   const tick = g.every(0.5, () => { ... });   tick.stop();
const chase = g.run(function* () {       // a sequence; yield waits for:
  yield 2;                               //   seconds
  yield () => s.found === 3;             //   a condition
  yield anna.say('Over here!');          //   anything that finishes: a line, a walk, a movement, a sound, another g.run
  yield [joe.goTo(car), june.goTo(car)]; //   all of these
  yield* cutToHouse();                   //   another generator
});
chase.stop();   chase.done
```
What belongs together in time belongs in one `g.run`, not in flags and counters in `update`. Several run side by side. It begins with the next
step: a flag that others look at ("a scene is on") is set before the call, not in its first line.

**Chance** `g.rng.next()` 0..1 | `range(a, b)` | `int(a, b)` both included | `pick(list)` | `chance(0.3)` | `shuffle(list)` | `bell(spread)` around 0 | `fork('name')` a stream of its
own, so that a change here does not change everything there. The same seed gives the same run.

**Ending** `g.end({ won: false, title: 'THE TAPE ENDS HERE', lines: ['3 of 5 found'], score: 1200 })`; once is enough, later calls do nothing. `g.over` holds it. From then on `update`, `each` and the autopilot
rest. `show` comes once more, with `g.over` set: the hit that ends it is seen and heard there like every other, and what hums is let go of. The world and every `g.run` go on, 2.2 s until the results come, or
`hold: 6` seconds: begin the sequence that shows how it ended (the bus drives off) before you call `g.end`, or go on after it in the same one. He still has the controls meanwhile (`g.player.frozen = true` takes them). Esc brings the results at once. Sounds that loop fade behind them; music and surroundings stay.
`g.checkpoint('Moose Bar', { strip: 2 })` offers "From Moose Bar" after a loss; opened again before he has won, the title goes on from there first, and "From the start" asks once more. In that run `g.from` is `{ strip: 2 }`, otherwise null: read it at the start of `build`. (One in the first three seconds is the beginning, and is not offered.)
**To go on from any moment**, not only from checkpoints: `resume: (g, s) => ({ at: [g.player.position.x, g.player.position.z], reels: s.found })` in game(), below `build` like everything that takes `s`. It is asked when he pauses, puts the page away or closes it, and every 20 s; the title goes
on from there, and `build` finds it in `g.from`: let one function make both this and what checkpoints keep. Null means not now (in a fall, in a cut). A run that is lost falls back to its last checkpoint. Those who play together at one device have places of their own.

**Kept between visits** `g.saved.set('tapes', 3)`, `g.saved.get('tapes', 0)`: plain values; one of another kind than you ask with counts as none. What you add to, read right before you write it: the game may be open twice. The first build writes `games/<name>/id`: what players have kept hangs on it, so it stays with the game. The best `score` is kept and shown by itself.
On 52in1.com all this goes with a player to his other devices (the packer names it in `hub:saves`): what he has done, never something of this screen, and ids, not sentences. A later build of your game meets what an older one kept: `const { strip = 0 } = g.from ?? {}`. `g.tries` is 0 in a player's first run
(show the hints), `g.seed` this run's number.

**Made once** `const ice = g.once('ice', () => paint(1024))`: a texture you paint, a shape, a table you work out is made in the first run only and kept, on the graphics card too; without it every start, retry and scene of the title makes it again. What it depends on
goes into the name. No meshes: keep their shapes and materials.

**What players may choose**, for the first page of Settings, "This game": how hard it is, what helps them. Kept between visits; in rounds of 52in1, challenges and scenes of the title everybody has the usual answers, and each other set has a best score of its own.
`choices: { suspects: ['The people inside', { calm: 'Calm', real: 'As they come', hard: 'On edge' }, 'real'] }` in game(): name (26 letters), answers (2 to 6, 20 letters each), the usual one. Read it anywhere, `build` included: `if (g.choices.suspects === 'hard')`.
A run goes by what was chosen before it. A fourth entry `{ live: true, hint: 'One line about it' }` lets a change count at once: for helps that `update` asks for. In rounds of 52in1 and in challenges the usual counts, for all alike; `always: true` marks what decides nothing there, such as noises in writing: it is each player's own, and in a round the page shows only that and takes a change at once. `./gecam play games/x --choose suspects=hard` (shot, film, keys as well) tries one; `test` plays each for a while.

**How it was made**, for the credits: `about: { source: 'The Turn of the Screw (1898)', plan, genre, perspective, art, animation, audio, online, testing, research, environment, model: 'Anthropic, Claude Opus 5.6', effort: 'high',
feedback: { testing: ['...', '...'], engine: ['...', '...', '...'], prompt: ['...', '...'] } }`. Plain text; what is left out reads "unknown". Day and technique the tool knows; "added on import" is where whoever publishes the page writes time and cost.
An `exit-interview.json` in the game's folder does for all of it: `import interview from './exit-interview.json';` and `about: interview`. Headings, labels and questions stand in the credits as builders for 52in1 are asked for them.

**For whoever tries it out** Name the four to eight numbers that decide how your game feels, and they are sliders in the pause menu's Dev mode, live while the game runs:
```ts
tune: { patience: [0.7, 0, 1, 'Its patience'], far: [24, 8, 60, 'Metres it walks', 2] },   // in game(): value, least, most, name (26 letters), step
if (watched > g.tune.patience * 40) ...                  // read it where it is needed: a copy made in build counts only from the next try on, and the slider says so
```
`./gecam play games/x --tune patience=0.4` (shot, film, keys as well) moves the same ones. `dev: { places: { 'The bridge': { strip: 3 } }, toggles: { paths: 'Paths they walk' } }` adds places to go to before anybody has got there (`g.from`), and
switches of your own: `if (g.dev.paths) ...`, `--tune paths=on`. Dev mode has more by itself: pace, stamina, health, battery, moonlight and the car's strength, nothing that hurts or runs out, slow motion, single
pictures, every checkpoint, the autopilot, a free camera, readings of the machine, and "Copy the values" for whoever changes the source. While anything is changed the picture says DEV and nothing is saved, nor after a checkpoint that was reached that way.

**For yourself** `g.log('door open', n)` appears in `play` and `shot` with its time. `g.args.scene` is what `--set scene=house` says: begin there, to look at a later part.
`g.demo` is true on the title screen only (`shot --title` shows that run): start it where there is something to see. `g.auto` is true whenever the autopilot plays.

**The autopilot** presses the same buttons as a player, 60 times a second. It plays the title screen, `play`, `shot`, `film` and `test`.
```ts
autopilot(g, s, pad) {
  if (pad.walkTo(door, { near: 1.2, run: true }) && pad.lookAt(door)) pad.press('interact');   // each is true once it is there
  if (enemy.alive && pad.shoot(enemy)) return;             // aims, waits for steady sights, spares bystanders; false without a free line
  pad.drive(road.route, { kmh: 180, skill: 0.9 });         // the player's car
  pad.land(strip.route);   pad.flyTo([800, -2000], { height: 300 });    // the player's aircraft
  if (!pad.board(car)) return;   pad.board(null);          // walks to a car of g.player.boards and gets in; stops and gets out. A boat as well, from a quay, out of the water
  pad.sailTo([40, -90], { knots: 7 });                     // at the wheel of a boat: casts off, goes there, comes to a stand
  pad.set('aim', true);   pad.vector('move', 0, 1);   pad.look(0.4, 0);   pad.press('fire');   // sticks -1..1; what it does not set this time is let go
  g.ui.answer('yes');                                      // an open g.ui.ask
}
```
Give it a plan, not reflexes: a list of steps, the first that is not done. Let it lose sometimes: a game it always wins in half a minute is too easy, one it never
wins is broken. `./gecam play games/x --runs 10` counts, and says of each run that does not end where the player stands and what the autopilot is at.

**Going round the engine** `g.scene` is the three.js scene, `g.engine` everything underneath: `g.engine.use('tide', { step(dt) {}, frame(dt) {} }, 3.5)` adds a system, `g.engine.system('sky')`
finds one. Order: `game` (your `update`) 0, `sky` 1, `player` 2, `people` 3, `vehicles` 4, `world` 5, `weapons` 6, `fx` 7, `cam` 8, `sound` 9, `ui` 10.
