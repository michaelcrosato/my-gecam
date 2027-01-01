# Movements - everything people can do ({n})

Find one in your own words, see it, use its line:
```
./gecam find somebody comforts a crying friend --kind move --look     # best first: what one sees, what it needs, its line of code; and film strips of the best four
./gecam help moves kitchen dance                                      # one set or several, a line each; `help moves knock`: all about one; `look knock hug`: film strips from two sides
./gecam help moves missing                                            # what nobody can do yet, and why; `find` says so as well
./gecam shot games/backlot --set move=salsa_dip --at 6                # on tape, on a set: BACKLOT is the playground where all of them can be seen
```
**One call for nearly all of them**: `person.act(name, { ... })`. It returns something to wait for, takes care of the way there, and ends by itself or with the next order.
```ts
yield joe.act('wave');  joe.act('smoke', { seconds: 20 });  joe.act('dance', { loop: true });      // once; so long; until the next order. What only the arms do goes on while he walks or sits
yield june.act('shake_hands', { with: walt });                                                        // two people: she goes up to him, both turn, hands meet; done when both are free
yield joe.act('knock', { on: door });  yield joe.act('pick_up', { on: cup });                         // at a thing or a place: goes there first, does it there; what he picks up is in his hand then
yield joe.act('open_drawer', { on: desk, part: 'drawer' });  yield joe.act('vault', { on: wall });      // furniture that opens: g.props.opens('fridge', { at }), see `help world`; over, under and up things, as high as they are
yield joe.act('throw_ball', { to: june });  yield joe.act('walk_old', { to: [3, -8] });  joe.gait('old');   // to somebody; a way to walk, just there; or from now on
joe.act('drink', { thing: 'mug' });  joe.act('wave', { with: june, hand: 'left' });                   // with this in the hand instead of the usual; meant for her, with that hand
joe.say('That big!', { act: 'this_big' });  joe.act('knock', { on: door, silent: true });             // a gesture with the words. What one hears of a movement comes with it: `silent` leaves it out
```
Things a movement needs (a glass, a broom) are in the hand by themselves if it is empty. Through doors, up stairs and into cars people go by themselves: `yield joe.goTo(hall, { shuts: true })` shuts the door behind him, `yield joe.ride(car, 'passenger')` gets in by the door,
`ride(null)` gets out. `goTo(place, { facing: june })` walks backwards or sideways and looks at her. `doing: 'smoke'` in `g.people.add` does one for good; whoever has nothing to do scratches his neck, looks at his watch and yawns when others do.

**Two of them**: whoever is told goes to the other one, round him if he looks away, so a hug takes its own seconds and two or three for the way; `seconds` counts from the touch on. The other one stays where he is, is told nothing, and is free again when it is over. Who is helped up or
comforted sits first (`joe.sit(chair)`, a chair with room before it, not one at a table). `arm_in_arm`, `hand_in_hand`, `arm_round`, `lead_by_hand` go `to: [x, z]`, also through doors, where the other one falls in behind. `joe.handTo(june)` gives her what he holds; from across the room he brings it. Whoever sleeps sleeps on until `wake_sleeper` (on a seat) or `wake_lying` shakes him.
Whoever cannot get where he was told to go says so in the report of `./gecam play`.

**Whole situations** are such lines one after the other, in `g.run(function* () { ... })`. Let things overlap: the next one begins while the last one still ends.
```ts
yield joe.act('unlock_door', { on: door });  yield joe.goTo(hall, { shuts: true });  yield joe.act('switch_light', { on: lamp });  joe.sit(armchair);              // somebody comes home
joe.sit(chair);  yield june.act('kneel_comfort', { with: joe });  yield june.act('help_up_seat', { with: joe });  yield june.act('arm_round', { with: joe, to: [2, -9] });   // somebody is comforted and taken home
joe.act('hold_door', { on: door });  yield 3;  joe.act('after_you');  yield june.goTo(inside);  joe.goTo(inside, { shuts: true });                                        // one hand stays on the door, the other one shows the way
dale.suspect({ complies: 1 });  g.people.order('Police! Hands up!', { by: ruiz, to: dale });  yield g.people.arrest(dale, { by: ruiz });  yield ruiz.escort(dale, car);          // police work: `help conflict`
```
A whole evening of them for seven people, in plain code: `games/last-round`. Three hundred short ones on real sets: `games/backlot/scenes/*.ts`.

**None fits? Make your own** in a few lines: say when which hand is where, and everything between is worked out (arcs, soft starts, breath). It plays over standing, walking and sitting, on every body.
```ts
g.people.teach('count_to_two', { about: 'counts to two on his fingers', keys: { seconds: 2.4, right: [[0.5, [0.15, 0.1, 0.55], 'point'], [1.3, [0.15, 0.1, 0.55], 'two'], [2.3, null]], head: [[0.6, 4], [1.6, 0]] } });
joe.act('count_to_two');
```
A key is `[second, place, shape, { palm, fingers, elbow, off }]`, `null` lets the arm go. Places on the body: brow visor eyes temple crown ear cheek nose lips mouth chin nape throat heart belly belt hip pocket seam back shoulder elbow wrist hand
(the other one's) thigh knee; or `[outwards, up, ahead]` in arm's lengths from the shoulder. Shapes: open flat rest fist point tips tube hook pinch thumb shake two three four five okay quote call crossed. `trunk: [[second, forward, to the left, turned left]]` and
`head: [[second, down, turned left, tilted left]]` in degrees, `low: [[second, 0..1]]` squats. `loops: true` with `round: [from, to]` repeats the middle. Other options as in the records: `upper`, `stays`, `thing`, `shows: 25` (turns to whom it is meant for).
What one hears of it: `sounds: [['clap', 0.5, 0.8], [1.2, 'thump', 1.5], [[0.4, 2.2], 'scratch']]`: at these seconds; so loud; from here to there. Words, each in his own voice or by what he holds: laugh chuckle cough sneeze yawn sigh sniff sob gasp snore hiccup
burp cheer whistle shh effort pain blow pant sip gulp chew spit kiss whisper clap snap slap pat rub scratch knock pound thump punch cloth fall scuff take put; or the id of any sound of the library.

**All their names**, by set:
