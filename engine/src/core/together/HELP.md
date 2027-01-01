# Several players: one picture for all, or a picture each

A game for one stays as it is; playing together extends it. Name the ways, and the title offers them:
```ts
export default game({ title: 'WARRANT', controls: 'shooter', together: 'split-screen co-op 2, same-screen versus 2-4', ... })
```
**Where** `split-screen`: a camera, a tape and a screen for each, 2 to 4. `same-screen`: one picture, and a crew that keeps everybody in it, 2 to 8. Both can be played online as well, by up to four in one world, each
at his own device: `shared-world`, comes by itself (`./gecam help shared-world`; `hub: { about: '...', online: false }` switches it off).
**How** `co-op` `versus` `other`. **How many** `2` or `2-4`. Then `g.play` is `{ where: 'split-screen', how: 'co-op', online: false }`, online `where` is `'shared-world'`; alone it is `'alone'` and `how` null: `if (g.play.how === 'versus') ...`.
Racing each other online, each in a copy of his own, comes by itself (`./gecam help hub`): there `where` is `'ghost'`, `'parallel'` or `'moments'`, and `g.players` is one.

A page on which everybody presses a button to take a seat (a controller each, one may take the keyboard), names and colours, "RED: the controller is gone", pause by anybody, results with everybody's
name: all there. Do not build it. (Most browsers show four controllers: with the keyboard, or both its sides, five or six can play at one device.)

## Rules for several
`g.players` is everybody. Alone it is a list of one, so what goes through it holds for one as well.
```ts
build(g) {
  g.player.walk({ at: [0, 8], as: ['police_detective', 'police_patrol'], hits: 2 });      // brings everybody along, side by side, each in the next figure of the list
  g.players.forEach((p, i) => p.drive(cars[i]));                                          // but a car for each
  for (const car of cars) g.player.boards(car);                                           // or they walk up to one and get in, whoever is there first; nobody rides along, so two of them need two
  g.player.usable(safe, { label: 'Open', use(who) { who.ui.tell('Empty'); } });           // whoever stands there gets the prompt; `who` has pressed. for: g.players[1] = only for him
  return { found: g.players.map(() => 0) };                                               // what each has: by g.player.n - 1
},
update(g, s, dt) {},      // once a step: the world. Here g.player is the first one: ask g.players.some(...) instead
each(g, s, dt) {          // once a step for everybody who is not out: g.player, g.input, g.cam, g.ui and g.weapons are his, also in every g.run and g.after that begins here
  if (g.input.consume('shout')) g.people.order();
  if (!g.player.alive) { g.out(g.player, 'hit'); if (g.players.every((p) => p.out)) g.end({ won: false }); }     // who is out watches the others
},
show(g, s, dt) {},        // the same for what only eyes, ears and hands get and what decides nothing: online it runs on every copy
autopilot(g, s, pad) {}   // for each as well: give them different things to do, by g.player.n
```
- What runs in a `use`, and every `g.run` and `g.after` that begins there, is in the name of whoever has pressed: `g.ui.goal(...)` there tells only him. What all of them are to do next: `for (const p of g.players) p.ui.goal('...')`.
- One of them by hand: `p.input` `p.cam` `p.ui` `p.weapons` `p.torch`, or `g.as(p, () => { ... })` for a whole piece of code. `p.name` and `p.color` are what the others see; `walk({ name: 'Keane' })` gives a name.
- **The end** `g.end({ winner: p, scores: [2, 1] })` says "RED WINS"; `winner: []` is a draw; without `winner` the highest score wins. Alone the first of `scores` is the `score`, and the best is kept. Whoever has left (`p.gone`) wins nothing. On one side they win or lose together, `won` as ever, whatever each has scored; `score: 1200` is what they have reached together. Everybody stands on the results. `g.standing(...)` counts for the
  player in whose name it is said (`each`, `g.as`), and in `update`, in nobody's name, for all of them: against each other say it in `each`.
- Doors, traffic, arrests, blasts and people who look up know all of them. But only who is named is fought and hunted: `thug.fight({ against: [...g.players] })`, `hunter.stalk(g.players)`: it wants whoever strays from the others or carries a light.
- **Out** `g.out(p)`: he watches the others, and `each` leaves him out. His car rolls to a stand; one with `boards()` is free for the next, who pulls him out of the seat, as he does with the dead. A `g.run` begun for him goes on: ask `g.player.out` before it touches `g.cam`. `p.walk({ at, health: 100 })` brings him back into the game.
- Players can hurt each other. `g.weapons.onHit((hit, by) => { ... })` tells you: `hit.person` is the body, `p.person` of one of them, and `by` the player who has fired.
- The usual mistakes: `distanceTo(g.player.position)` in `update`; `by === g.player` (write `g.players.some((p) => p === by)`); one counter for all; a goal that one alone can finish while the other is far away.

## `same-screen`
`g.cam.film(g.players)` (comes by itself), `trackside(route, g.players)`, `helicopter(g.players)`: filming one of them films them all. The crew steps back when they spread and swings round when
nobody is well seen. On foot one is held back softly at the edge of the picture; a car that falls out of it comes back beside the leader. The stick moves as seen in the picture; with guns the right
stick aims as seen in it. Names stand over the heads at first, and again for whoever pushes the stick he does not need. Everybody needs a body: `as: [...]`. `g.cam` and `g.ui` are everybody's here;
a prompt or a note for one has his colour. Rooms are hard for one picture: open places, yards, roads.

## `split-screen`
Two side by side, on upright windows one above the other, three and four in quarters; with three the fourth shows a crew that films all of them. Each records like his own camera, with his own exposure,
focus and stamp; only a thin black line between.
- In `build` and `update`, `g.cam` and `g.ui` speak to all: `g.cam.held('chest')`, `g.ui.goal('...')`, `g.cam.cut(...)`. `g.cam.inFrame(p)` is true if anybody has it in the picture, `g.cam.maySee(p)` if anybody could.
- `g.ui.gauge` and `g.ui.draw` are read once for each: `() => s.nerve[g.player.n - 1]`. A half is narrow: two or three readings, short words, `{ whole: true }` and `pic.width` for drawings.
- There is no second picture in the corner (`g.cam.inset`). Mirrors, dashboard and hands are there for each.
- **What it costs** (RTX 4070 SUPER, 1600x900): two halves 10 to 14 ms of the graphics card where one picture takes 6 to 9, and up to twice the processor's drawing. Three and four take turns from the
  start, every other picture each, and cost the card what one picture does; two begin to do so where it is too slow. Fewer cars and smaller crowds than alone help most. (`same-screen` costs nothing.)

## Trying it
```
./gecam play games/x --together 'split-screen versus' --pictures 12     two bots play; look at every picture. More of them: --together 'same-screen co-op 4'
./gecam shot games/x --together split-screen --at 20 --size 900x1600    also film; the name of the place is enough where it is clear
./gecam keys games/x --together 'split-screen co-op' "W 2, F"           you are the first, bots are the others
```
See `games/warrant` (two officers, a vest camera each), `games/wangan` (the other player is the rival), `games/big-feet` (two in one picture, and what one does helps the other).
