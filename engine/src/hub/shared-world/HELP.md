# One world for several, each at his own device

What can be played together at one device (`together: 'split-screen co-op 2-3'`, `./gecam help together`) can be played on 52in1 by up to four friends in one world as well, each in front of a picture of his own; on one side
also by one alone. That comes by itself, and `g.play` is `{ where: 'shared-world', how: 'co-op', online: true }`. `hub: { about: '...', online: false }` switches it off, `online: ['co-op']` all but that.

One copy of the game, any of them, runs the rules: `update`, `each`, every `g.run`, and everybody the engine moves. The others are told where things are, what happens, what is said, heard and cut to. Everybody moves
himself, on foot, at the wheel, at the stick, and nobody waits for his own controls. (The first `update` alone runs on every copy, as `build` does. `g.decides` says at any time, in `build` too, whether this is the copy with the rules.)
So a game that is written for several at one device needs hardly a line; mind three things:
```ts
export default game({ controls: 'walk', together: 'split-screen co-op 2-3', ...          // and so online: co-op for 1 to 3
  build(g) {                                       // 1. runs on every copy: every place, and every mesh of your own, has to be made here, hidden until its time comes
    g.player.walk({ at: [0, 8], as: ['man_hoodie', 'woman_brown_jacket'] });
    const s = { gate: g.world.add(bars, { at: [0, 0, -9], moves: true }), open: 0, scared: 0 }; g.ui.gauge('gate', () => s.open, { bar: true }); return s;
  },
  update(g, s, dt) {                               // 2. runs on one: what the others have to know stands in what build() returns
    if (g.players.every((p) => p.out || p.position.z < -7)) s.open = Math.min(1, s.open + dt / 3);
    s.gate.position.y = s.open * 2.2; s.scared = Math.max(0, s.scared - dt);
  },
  show(g, s) {                                     // 3. runs on every copy after each step, for each player: what follows from that for eyes, ears and hands
    if (s.scared) g.cam.shake(s.scared * 0.2); g.input.hum('heart', s.scared ? 0.3 : 0, s.scared ? 0.1 : 0);
  },
```
- **In the state travel** numbers, words, lists, `Map`, `Set`, plain objects, places, players, people, cars, things and the meshes `build` has made. A class of your own, a function and a variable outside of it do
  not: gauges, drawings, `show` and `when` must not ask for them. Something that has no value yet is `null`. Keep it small: hundreds of things that move in it in every step arrive late.
- **On the way** you may make people, cars, aircraft, races, models, lamps and things to use, and bring somebody back with `p.walk({ at, health: 100, as })`. A mesh of your own is only moved, turned, shown, hidden,
  taken away, put back and given into a hand then: it has to be in the world or in the state. Places, crowds, gauges and drawings begin in `build` as well, empty or hidden until their time comes. A call with a function
  in it, such as a note with a drawing, belongs into `show`: `if (s.reads === g.player.n && !shown) { shown = true; g.ui.note(text, { draw }); }`; and so does whatever you do with a second picture (`g.cam.inset`)
  or a holder of your own. Sequences run on one copy only: no `g.run`, no `g.after` in `show`.
- **What he does himself he sees at once** only where `show` takes it from his own hands: what comes back from the rules is a quarter of a second old. `if (g.player.here && g.input.held('winch')) turn(handle)`, a click for a press
  (`g.input.pressed`), the needle of his own gauge. What has come of it, points and hits, waits for the state.
- **`show` runs for each player on every copy**, also when it is over (once, with `g.over` set; only where 52in1 calls time its results come at once, and what a last `show` would do nobody sees or hears). Sounds without a place are in his own ear: of a friend's you hear them from where he stands; `g.player.here` is whoever sits at this machine. What a copy has to do only once in a step, however many play: `if (g.player === g.players.find((p) => p.here))`. Do not
  write into the state there: it is told only from the rules, and the copies would no longer be alike (`hub` says so).
- **Rules that judge by eye** ask what he had before him when he pressed, for it was a moment ago: `g.saw(g.player, ghost)` is where the ghost was on his screen, `g.saw(g.player)` the `g.time` of that picture. For whoever plays at one
  device it is now. `p.input.device` and `p.input.settings.touchAim` are his own.
- **Whoever leaves** is out, and `p.gone`: ask for `!p.out`, not for `g.players[0]`, and give back what he alone had. Against each other the last one wins by himself a second later, with what he has (`hub: { walkover: false }`: he plays on);
  on one side it is over when the last one who was still in it has gone. If the copy that runs the rules leaves, 52in1 ends the round.
- **Nobody waits**: a sheet that one of them reads does not stop the world. What two have to do together needs a moment in which both are there, not the same tenth of a second: what one does the other sees a quarter of a
  second later.
- **`same-screen`** has no one picture for all here: everybody gets a crew of his own, and `g.cam.film(g.players)` means that each films his. For a scene that is for everybody film whom it is about, and film each his own
  man again afterwards: `for (const p of g.players) p.cam.film(p.person!)`.
- **Words** go from copy to copy as lines of your list, so that each may read them in his own language: write whole sentences where they are shown (`./gecam check` finds what is in no list).

**Trying it**
```
./gecam play games/x --together 'split-screen co-op'      the rules, at one device: first of all
./gecam hub games/x --mode shared-world                    the finished page on 52in1's poor network: two to four copies, one that hosts without a player, the host leaves
```
The pictures `hub` leaves in `out/hub/` show one moment on all copies: the same people at the same places, the same door open, the same words? It also says whether all have built the same world. They do not if `build` asks for
something that is not the same everywhere: the time of day, `Math.random`, `g.player.here`.
