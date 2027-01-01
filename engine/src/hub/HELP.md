# Playing with others on 52in1.com: rounds, ghosts, one world for several, challenges, scenes of the title

[52in1](https://52in1.com) lets up to four friends play a game together, each at his own device. **Every game can do that without a line of code**: all play the same world from the same start, whoever
gets further or is there first wins, and each sees the others as ghosts: half there, no shadow, nobody in the game knows of them. (Only a scene that nobody plays, `controls: 'none'`, has no rounds.) You say what your game is, what counts, and what is worth showing. Several at **one** device, on one screen or a divided one: `./gecam help together`.

```ts
export default game({
  title: 'TAPE 4', subtitle: 'Hi8, found beside Route 9', controls: 'walk', ...
  hub: { about: 'Follow the reflectors into the wood, find the five things they left, and get out.' },   // the one thing that is asked for: at most 200 letters
  challenges: { ... }, clips: { ... },                                                                    // below
```
More of `hub`, each with a default from the game itself: `genre: 'Horror'`, `tags: ['story', 'exploration']`, `color: '#7a2f1a'` (its icon), `goal` (how to win, 60 letters) and `howto` (the controls, 80) for the
card before a round, another card for one kind of round (`cards: { versus: { goal: 'Win the most points in twelve passes', minutes: 2 }, 'co-op': { ... } }`; also `ghost`, `parallel`, `moments`), `controls` (160, for its page: 'WASD or left stick to move; H or D-pad down to shout'; which keys a second player at the same keyboard has for what you name comes by itself), `minutes`, `source: 'The Blair Witch Project'` if it is based on something, `as: 'ranger'` (whose body the others see, where the player has none), `ghost: false` (nobody sees anybody).

**What counts** `g.standing(s.found * 100 + metres, 'points')`: how the player stands right now, higher is better, in every `update`. It is shown on 52in1's scoreboard and counts when time is called. At the end
`g.end({ won, score })` ranks by `score`; a win without one ranks by its time, before everybody who has not won; a loss without one by the last standing. So use one scale for both. A game that says nothing gets metres
from the start (on foot), kilometres (driving, flying) or seconds held out (`shooter`, `camera`).

How it ended can be seen in a round as well: 52in1's results come up as late as the game's own would (2.2 s, or `hold` of `g.end`), and the time that counts is that of the end.

**In a round** there is no title, no pause and no second run, the first key or click takes the mouse, and time does not wait, not even for somebody who reads a `g.ui.note`; in a challenge neither, wherever it is played. `g.round` is `{ mode, players, me, seconds, limit }`, otherwise null: `if (g.round) skipTheOpening();`. `players` have `name` and
`color`: draw names as text. The top right corner of the window belongs to 52in1's scores: gauges, captions and `g.ui.room(...)` keep away by themselves, a drawing at fixed places has to do it.
On a phone held upright everything written begins below the scores, your drawing too, and the pause button always stands at the left then.
The same start for all comes from `g.rng` and `g.seed`; never from real time.

**One world for several** What can be played together at one device (`together`, `./gecam help together`) can be played online as well, by up to four in one world, each at his own device; on one side also by one alone.
That comes by itself too. What to mind when you write for it: `./gecam help shared-world`.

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
- Three sorts of goal: reach `target` (over as soon as `watch` gives it), `lasts: true` (hold out; seconds are counted), `most: true` (as much as possible; `target` is what a good first try makes, and when the time is up without it the page says so and calls nobody a loser).
- `goal` also stands on the screen, from the countdown on; in a moment nothing else does, whatever the game itself passes to `g.ui.goal`. How it is done, which keys, belongs into one `g.ui.tell` in `set`: it follows as soon as the clock runs. `watch` starts at 0 and says how far he has got also when he fails. `args` and `from` give `build` what `g.args` and `g.from` are, to begin further in. `g.challenge` is its name, or null.
- Where it begins with a cut or a move, `skip: 0.5` lets half a second go by unseen first, in which nothing is won or lost: friends look at that picture during the countdown, and people need a moment to stand still.
- If the game ends itself meanwhile, by `g.end` from wherever, that is the end of the challenge too, and its `won` decides; with `most` only the score counts.
- `verb` is one of 52in1's thirty: aim balance block build catch climb collect defeat defend destroy dodge drift escape find fly hide hit jump land park race reach score shoot sneak solve steer stop survive throw.
- Most people reach it at the first try, but not nearly all. The autopilot has to win it, in four worlds; where it would not, write one beside it: `autopilot(g, s, pad)`. Nobody wins by doing nothing or holding one button.

**Clips** are the scenes the title screen plays in turn, and what trailers are filmed from: one take each, 10 to 20 s, the same every time.
```ts
clips: {
  'the stairs': { seconds: 14, from: { found: 3 } },                 // `from`: what g.from is, as from a checkpoint; also args, seed, challenge
  'caught by the light': { seconds: 12, challenge: 'battery', skip: 4 },   // skip: seconds that go by unseen first
},
```
Without them it plays the beginning and what comes after the first six `g.checkpoint(...)`. The card stands 10 s between two scenes, and a page of the menu closes after 60 s: `attract: { idle: 10, between: 0, pages: 10 }` in game() sets another rhythm (0: scene after scene). In clips `g.demo`, `g.cheat.safe` and `g.cheat.endless` are true: nothing the engine decides hurts him and nothing runs out. What your own
code decides may ask: `if (caught && !g.cheat.safe) g.end(...)`. In the page `window.attract.clips` lists them and `await window.attract.play('the stairs')` shows one; `?noui` in the address leaves nothing over the picture but what the
camera itself writes, `?noui=all` not even that.

**One of several.** Where finished games stand side by side on a site of yours, put `<meta name="gecam:home" content="../index.html">` into the head of each page: its title then ends with *Other games*, and Back leads there too.

**Trying it**
```
./gecam play games/x --challenge battery       the autopilot plays it (also: shot, film, keys); --clip "the stairs" shows a scene
./gecam test games/x                           also: every challenge in each of its worlds, every scene, and what 52in1 still misses
./gecam package games/x --model "Claude Opus 5.6" --effort max --harness "Claude Code"     PACKAGE/: the page and its three pictures, read by 52in1's checker
./gecam hub games/x                            the finished page in 52in1's harness: every round it tries before friends may play it (--mode ghost --players 3, --mode shared-world: only those)
```
Look at the pictures `hub` leaves in `out/hub/`: do all start alike, do the others look right? The three on the wall are the title and two moments of the autopilot's run: `hub: { covers: [12, 'the stairs', ['the door', 4.5]] }` chooses
others, by second or by clip. Of a shared world look at one moment on all copies side by side. The page is called after the title, and in other letters than Latin ones after the game's folder. `NOT JUDGED` in the report means that this machine was too slow or that nobody moved: try it alone.
