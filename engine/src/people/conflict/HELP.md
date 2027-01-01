# g.people, when it gets serious - fights, squads, the wounded, police work, something that hunts

One line sets somebody going, then leave them alone; `person.peace()` ends all of it: weapon down, free for orders again. Every option: `./gecam help conflict --types`.
Children have no part in it: weapons, hits and cuffs on them are refused, shots pass them by.

## Fighting and fear
```ts
thug.fight({ against: g.player, weapon: 'revolver', skill: 0.4, courage: 0.5 });   // done: gave up (hands up, mood 'calm') or dead. weapon: ./gecam find gun
thug.fight({ against: squad, hold: true, from: [9, -30] });   // runs in from there; at his post he ducks, comes up to shoot, shifts his place
girl.fear({ of: thug });                                      // backs away, runs, puts the hands up when cornered
```
They see 70 m by day, at night 4 m plus 20 m per lux on you (three times that with your torch on), 75 degrees to either side, less when you crouch; hear steps at
6 m, running at 18 m, shots at 60 m (`g.people.noise(point, 0.5)`); warn for 2 s (`warns: false`: ambush), take cover, reload, search. `skill` 0 .. 0.5 .. 1: 20, 40, 70 %
hits at 10 m. `courage`: aimed at from near by they give up after 3 s at 0, 13 s at 0.4, never above 0.65; two or three hits are enough up to 0.8.

## Squads
Soldiers, police, a gang; with the player, somebody else or nobody (`leader: null`) at the head. A partner is a squad of one. They need no further code.
```ts
const team = g.people.squad([marlow, deets, doc], { leader: g.player, weapon: 'rifle' });   // follow him, two ahead in his picture; formation: 'wedge' 'file' 'stack'
yield team.goTo([0, -40]);  yield team.hold();  yield team.attack(foes);  yield team.enter(house, { first: 'leader' });  team.follow();  team.ceaseFire();
team.on('contact', (enemy, by) => {});    // also 'hit' 'down' 'up' 'clear' (who);  team.contact  team.standing.length  team.say('Move!', { loud: true })
```
Under fire some run to the next cover while the others shoot; they call out what they see, never shoot through you, each other or bystanders, make way in
corridors, catch up unseen, and help their wounded: `joe.wound({ where: 'leg', bleeds: 75 })` lies there and calls; `joe.help(doc)`, or you hold `interact` beside
him. `joe.holdsOut = 90`: what would kill him wounds him, unless it does more than 90 to his head or 150 anywhere; the next bad hit is his last.

## Police work
```ts
// in game():  actions: { shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout', mode: 'foot' } } (in a car H is the horn)     in update():  if (g.input.consume('shout')) g.people.order();
const house = g.place.rowhouse({ at: [0, 0], facing: 180 }), { street, door, kitchen, living, bedroom } = house.spots;
g.player.walk({ at: street, facing: door, as: 'police_patrol' }); g.weapons.give('pistol'); g.player.torch = { on: true, battery: 1, drain: 0 }; g.cam.held('chest');
const ruiz = g.people.add('police_vest', { at: street, name: 'Ruiz' }), s = { out: 0 }; g.people.squad([ruiz]);
const dale = g.people.add('man_hoodie', { at: kitchen, name: 'Dale', doing: 'phone' }), rose = g.people.add('woman_cardigan', { at: living, name: 'Rose' }), kurt = g.people.add('man_denim_cap', { at: bedroom, name: 'Kurt' });
rose.suspect({ complies: 0.95, holds: 'remote', hesitates: 2 });        // turns round with something dark in her hand, and is slow to understand
dale.suspect({ complies: 0.4, courage: 0.2, hides: house.hides });      // two orders, or he runs, shuts the door behind him and hides in a closet
kurt.suspect({ fakes: true, weapon: 'revolver', courage: 0.6 });        // gives up at once, with a gun in his belt: look away and he goes for it
for (const p of [rose, dale, kurt]) g.people.arrest(p, { then: () => ruiz.escort(p, street, { then: () => { if (++s.out === 3) g.end({ won: true, title: 'HOUSE CLEAR' }); } }) });
g.people.on('shot', ({ who, by, armed, surrendered }) => { if (by === g.player && (!armed || surrendered)) g.end({ won: false, title: `${who.name.toUpperCase()} WAS NO THREAT` }); });
g.run(function* () { yield 2; g.people.order('Police! Search warrant!'); g.ui.goal('Bring everybody out'); });
```
**Orders** `g.people.order(words)`: the player shouts them (caption and voice come by themselves; `by: partner` for somebody else). "Hands up", "on your knees", "on the ground", "turn around", "come out"
are understood; without words it says what fits. Heard at 12 m, at 10 m round one corner or through one open doorway, at 4 m through a shut door, not through floors. Whoever hears it is startled for 0.3 s, turns with the hands half up, and decides after 0.5 to 1.3 s; a
second order and a gun pointed at him count more, two different ones at once confuse, the same again within a second is one. `person.answer`: 'none' 'thinking' 'complies' 'refuses' 'flees' 'fights'; `g.people.on('answer', ({ who, answer }) => {})`.
`suspect` also takes `deaf`, `foreign`, `holds: 'gun'` (or one by its name, 'shotgun'), `skill`; without `hides` he runs out of sight, never to where you cannot follow as the doors stand (one you can kick in is fine); `runsTo: yard`: he runs there as soon as he notices you, whatever you shout. Whoever gives up behind a shut door opens it and comes out by himself. Nobody needs `suspect` to answer: others do it like frightened bystanders. A fight can be shouted down, too. Kneeling or lying they need longer to try anything.
**Cuffs** `g.people.arrest(person)`: hold `interact` for 2 s beside whoever has given up, and on for the next one beside you; `by: partner` does it instead. Asked for again while it goes on, it goes on, and so does `escort`. `person.cuffed` (also to set): hands behind the back in everything he does.
**Out** `partner.escort(person, place)`: by the arm, through doors and down stairs; name a car as the place and he sits in the back, a second and a third prisoner beside him; when it is full the journal says so. `then` is called when they are there; it is also `done` when one of them falls on the way. Also for children and the unhurt.
**Rules** are yours: `shot` says who was hit, by whom, and whether he was `armed`, had `surrendered`, was `cuffed`, what he was `holding`, and if it `killed` him.

## Something that hunts in the dark
```ts
g.place.forest({ size: 150, paths: [[[0, 60], [6, 5], [-20, -45]]] }); g.player.walk({ at: [0, 58], facing: 0 }); g.player.torch = { on: true, battery: 1, drain: 1 / 480 }; g.cam.held('hand');
const it = g.people.add('creature_tall', { at: [-60, -60] }), hunt = it.stalk(g.player, { patience: 0.6 });     // where it stands does not matter: it is not there until it comes
hunt.on('comes', () => g.log('it is about'));  hunt.on('seen', () => g.log('seen'));  hunt.on('near', () => g.cam.glitch(0.5));  hunt.on('caught', () => g.end({ won: false, title: 'THE TAPE ENDS HERE' }));
```
It comes nearer from tree to tree and corner to corner, walks when you walk and stops a moment after you, stands half hidden where the light ends, does not stir while you look, and is gone when you look
away. Looked at for too long it draws back, which costs it `patience`; once that is over, it charges: growl or scream first, 3 s before it can be there. It goes by steps (dry leaves: 39 m running, 15 m walking, 4 m crouching; grass
half of that) and by your light (60 m); a dark body it sees from 6 m, one that keeps still and low from 2 m. **Light out, two to four metres to the side, crouch, wait** until it has gone past, on the other side: say so in the game. One time in ten it finds him all
the same; `misses: 1` makes that never, a rule he can rely on.
A light has its price: while it sees one its patience (20 s at 0, a minute at 0.5) runs out twice as fast; `light: 5` makes that five times, 1 costs nothing. In a house it comes in by any door that is not
locked (`enters: false`: never); with no way in it goes round it (`state` 'prowls'), looks in at the windows, tries the doors, goes away after a minute and comes back, and there it charges nobody.
Long darkness brings it back sooner and nearer; a noise leads it astray once it has lost you (`g.people.noise(stone, 0.4)`). `nerve: 'flees'` fears the light, `'charges'` hates being looked at.
`near`, `rest`, `catches`, `speed`; `hunt.state` 'away' 'nears' 'watches' 'searches' 'hunts' 'prowls'; events also 'hunt' and 'lost'; `hunt.distance`; `hunt.charge()`; `hunt.leave(30)`, also after 'caught' when the game goes on. Something harmless that only shows itself: `it.appear()`, in `help people`.
