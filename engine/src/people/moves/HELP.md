# Movements - everything people can do ({n})

Find one in your own words, see it, use its line:
```
./gecam find somebody comforts a crying friend --kind move     # best first, each with what it needs and its line of code
./gecam look hand_on_shoulder shake_hands                       # film strips from two sides, seconds, what comes before and after
```
**One call for nearly all of them**: `person.act(name, { ... })`. It returns something to wait for, takes care of the way there, and ends by itself or with the next order.
```ts
yield joe.act('wave');  joe.act('smoke', { seconds: 20 });  joe.act('dance', { loop: true });            // once; so long; until the next order. What only the arms do goes on while he walks or sits
yield june.act('shake_hands', { with: walt });                                                              // two people: she goes up to him, both turn, hands meet; done when both are free
yield joe.act('knock', { on: door });  yield joe.act('pick_up', { on: cup });                               // at a thing or a place: goes there first, does it there; what he picks up is in his hand then
yield joe.act('walk_old', { to: [3, -8] });  joe.gait('old');                                               // a way to walk: just there, or from now on
joe.act('drink', { thing: 'mug' });  joe.act('wave', { with: june });                                       // with this in the hand instead of the usual; meant for her
```
Things a movement needs (a glass, a broom) are in the hand by themselves if it is empty. Chain them in `g.run(function* () { yield joe.goTo(door); yield joe.act('knock'); ... })`. `doing: 'smoke'` in `g.people.add` does one for good.

**None fits? Make your own** in a few lines: say when which hand is where, and everything between is worked out (arcs, soft starts, breath). It plays over standing, walking and sitting, on every body.
```ts
g.people.teach('tip_hat', { about: 'tips his hat', keys: { seconds: 1.9, right: [[0.5, 'brow', 'pinch'], [0.85, 'brow', 'pinch', { off: [0, 0.05, 0.03] }], [1.1, 'brow', 'pinch'], [1.8, null]], head: [[0.6, 8], [1.2, 0]] } });
joe.act('tip_hat');
```
A key is `[second, place, shape, { palm, fingers, elbow, off }]`, `null` lets the arm go. Places on the body: brow visor eyes temple crown ear cheek nose lips mouth chin nape throat heart belly belt hip pocket seam back shoulder elbow wrist hand
(the other one's) thigh knee; or `[outwards, up, ahead]` in arm's lengths from the shoulder. Shapes: open flat rest fist point tips tube hook pinch thumb shake. `trunk: [[second, forward, to the left, turned left]]` and `head: [[second, down,
turned left, tilted left]]` in degrees, `low: [[second, 0..1]]` squats. `loops: true` with `round: [from, to]` repeats the middle. Other options as in the records: `upper`, `stays`, `thing`, `shows: 25` (turns to whom it is meant for).

**All of them**, by set. `[needs]` what has to be there; a line of code where it is not `joe.act('<name>')`:
