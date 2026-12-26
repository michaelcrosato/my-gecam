# Playing with others on 52in1.com: rounds, ghosts, one world for several, challenges, scenes of the title

[52in1](https://52in1.com) lets up to four friends play a game together, each at his own device. **Every game can do that without a line of code**: all play the same world from the same start, whoever
gets further or is there first wins, and each sees the others as ghosts: half there, no shadow, nobody in the game knows of them. You say what your game is, what counts, and what is worth showing. Several at **one** device, on one screen or a divided one: `./gecam help together`.

```ts
export default game({
  title: 'TAPE 4', subtitle: 'Hi8, found beside Route 9', controls: 'walk', ...
  hub: { about: 'Follow the reflectors into the wood, find the five things they left, and get out.' },   // the one thing that is asked for: at most 200 letters
  challenges: { ... }, clips: { ... },                                                                    // below
```
More of `hub`, each with a default from the game itself: `genre: 'Horror'`, `tags: ['story', 'exploration']`, `color: '#7a2f1a'` (its icon), `goal` (how to win, 60 letters) and `howto` (the controls, 80) for the
card before a round, `minutes`, `source: 'The Blair Witch Project'` if it is based on something, `as: 'ranger'` (whose body the others see, where the player has none), `ghost: false` (nobody sees anybody).

**What counts** `g.standing(s.found * 100 + metres, 'points')`: how the player stands right now, higher is better, in every `update`. It is shown on 52in1's scoreboard and counts when time is called. At the end
`g.end({ won, score })` ranks by `score`; a win without one ranks by its time, before everybody who has not won; a loss without one by the last standing. So use one scale for both. A game that says nothing gets metres
from the start (on foot), kilometres (driving, flying) or seconds held out (`shooter`, `camera`).

**In a round** there is no title, no pause and no second run, and time does not wait. `g.round` is `{ mode, players, me, seconds, limit }`, otherwise null: `if (g.round) skipTheOpening();`. `players` have `name` and
`color`: draw names as text. The top right corner of the window belongs to 52in1's scores: gauges, captions and `g.ui.room(...)` keep away by themselves, a drawing at fixed places has to do it.
On a phone held upright everything written begins below the scores, your drawing too, and the pause button always stands at the left then.
The same start for all comes from `g.rng` and `g.seed`; never from real time.

**One world for several** What can be played together at one device (`together`, `./gecam help together`) can be played online too, by up to four friends in one world, each at his own device; on one side also by one
alone. That comes by itself. `hub: { online: false }` switches it off, `online: ['co-op']` all but that. One copy of the game runs the rules, `update`, `each`, every `g.run` and everybody the engine moves, and the
others are told, sounds, cuts and words as well; everybody moves himself. Write it for several at one device, and mind three things:
```ts
export default game({ controls: 'walk', together: 'split-screen co-op 2-3', ...          // and so online: co-op for 1 to 3
  build(g) {                                       // 1. runs on every copy: every place, and every mesh of your own, has to be made here, hidden until its time comes
    g.player.walk({ at: [0, 8], as: ['man_hoodie', 'woman_brown_jacket'] });
    const s = { gate: g.world.add(bars, { at: [0, 0, -9] }), open: 0, scared: 0 }; g.ui.gauge('gate', () => s.open, { bar: true }); return s;
  },
  update(g, s, dt) {                               // 2. what the others have to know stands in what build() returns
    if (g.players.every((p) => p.out || p.position.z < -7)) s.open = Math.min(1, s.open + dt / 3); s.gate.position.y = s.open * 2.2; s.scared = Math.max(0, s.scared - dt);
  },
  show(g, s) { if (s.scared) { g.cam.shake(s.scared * 0.2); g.input.hum('heart', 0.3, 0.1); } },     // 3. runs on every copy after each step, for each player: what follows from that for eyes, ears and hands
```
- In the state travel numbers, words, lists, `Map`, `Set`, plain objects, places, people, cars and things. A class of your own, a function and a variable outside of it do not: gauges, drawings, `show` and `when` must not ask for them.
- People, cars, aircraft, races, models, lamps and things to use may be made on the way as well. A call with a function or a mesh of your own in it, a note with a drawing, belongs into `show`, or players elsewhere do not see it.
- Whoever leaves is out (`p.gone`): ask for `!p.out`, never for `g.players[0]`. Nobody waits for a sheet that somebody reads: `g.ui.note` does not stop the world.
- A mode with one picture for all (`same-screen`) gives everybody online a crew of his own, and `g.cam.film(g.players)` means: each films his. For a scene that all shall see film whom it is about.

**Challenges** are stretches of your game with a goal; 52in1 opens straight into them, so begin in the middle of things: no way there, no story, and what to do is plain within a second. Write them **below `build`**
(from what that returns TypeScript learns what `s` is).
```ts
challenges: {
  battery: { kind: 'moment', seconds: 12, verb: 'find', goal: 'Find the car before the light dies', label: 'metres', target: 40,
    set(g, s) { g.player.warp([10, -40], 90); g.player.torch.battery = 0.1; },     // after build: puts everything into the middle of it
    watch(g, s) { return 40 - g.player.position.distanceTo(s.car.position); } },   // the score so far, in every step; or { score, lost: true } when it is over
  hold: { kind: 'short', verb: 'survive', goal: 'Stay alive until the light comes', seconds: 60, lasts: true, watch: (g) => ({ score: 0, lost: !g.player.alive }) },
  feet: { kind: 'medium', verb: 'find', goal: 'Find as many tracks as you can', label: 'tracks', target: 4, most: true, watch: (g, s) => s.found },
},
```
- `kind`: a **moment** lasts `seconds` 3 to 15; a game has five of them or none, and three are played in a row. **short** up to 150 s, **medium** 300, **long** 600: one is enough.
- Three sorts of goal: reach `target` (over as soon as `watch` gives it), `lasts: true` (hold out; seconds are counted), `most: true` (as much as possible; `target` is what a good first try makes).
- `goal` also stands on the screen; in a moment nothing else does, whatever the game itself passes to `g.ui.goal`. `watch` starts at 0 and says how far he has got also when he fails. `args` and `from` give `build` what `g.args` and `g.from` are, to begin further in. `g.challenge` is its name, or null.
- `verb` is one of 52in1's thirty: aim balance block build catch climb collect defeat defend destroy dodge drift escape find fly hide hit jump land park race reach score shoot sneak solve steer stop survive throw.
- Most people reach it at the first try, but not nearly all. The autopilot has to win it, in four worlds; where it would not, write one beside it: `autopilot(g, s, pad)`. Nobody wins by doing nothing or holding one button.

**Clips** are the scenes the title screen plays in turn, and what trailers are filmed from: one take each, 10 to 20 s, the same every time.
```ts
clips: {
  'the stairs': { seconds: 14, from: { found: 3 } },                 // `from`: what g.from is, as from a checkpoint; also args, seed, challenge
  'caught by the light': { seconds: 12, challenge: 'battery', skip: 4 },   // skip: seconds that go by unseen first
},
```
Without them it plays the beginning and what comes after each `g.checkpoint(...)`. In clips `g.demo` and `g.cheat` are true: nothing the engine decides hurts him and nothing runs out. What your own code decides may
ask: `if (caught && !g.cheat) g.end(...)`. In the page `window.attract.clips` lists them and `await window.attract.play('the stairs')` shows one; `?noui` in the address leaves nothing over the picture but what the
camera itself writes, `?noui=all` not even that.

**Trying it**
```
./gecam play games/x --challenge battery       the autopilot plays it (also: shot, film, keys); --clip "the stairs" shows a scene
./gecam test games/x                           also: every challenge in each of its worlds, every scene, and what 52in1 still misses
./gecam package games/x --model "Claude Opus 5.6" --effort max --harness "Claude Code"     PACKAGE/: the page and its three pictures, read by 52in1's checker
./gecam hub games/x                            the finished page in 52in1's harness: every round it tries before friends may play it (--mode ghost --players 3, --mode shared-world: only those)
```
Look at the pictures `hub` leaves in `out/hub/`: do all start alike, do the others look right? The three on the wall are the title and two moments of the autopilot's run: `hub: { covers: [12, 'the stairs'] }` chooses
others, by second or by clip. Of a shared world look at one moment on all copies side by side. `NOT JUDGED` in the report means that this machine was too slow or that nobody moved: try it alone.
