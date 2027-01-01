# g.people - people who walk, talk, look and act

```ts
const joe = g.people.add('ranger', { at: [4, -8], facing: 90 });      // ids: ./gecam find <words> --kind person ; ./gecam look ranger
g.people.add('guard_old', { at: [0, -20], doing: 'guard', name: 'Walt', voice: 'old_man_slow', mood: 'tired' });
```
Options: `at` (`[x, z]`: free ground, beside the car or table that stands there), `facing` (heading, place, or whom to), `name` (shown in captions), `mood`,
`health` (100), `doing`, `holds` (in the hand: any model, or bag cup can newspaper spanner), `voice` (fits the body by itself), `seed` (other clothes; `clothes: 'notSkin'` in `game({...})`: nobody looks undressed in the light of a torch), `like: norm` (in the same clothes as he, for whoever takes his place), `signed` (true: the tape shows the face; by itself it hides everybody's, see `./gecam help cam`). The first of an id wears what `look` shows, every further one other colours. They stand on one leg, put their hands where such people do, breathe, blink, look at people and into the lens, step round each other and make room for you, and turn their heads to whoever speaks. Do nothing for that.

**Who there is** (`_x` is `man_x` under Men and `woman_x` under Women). In uniform: police_patrol police_vest police_detective police_swat police_blue_shirt
guard_old guard_woman guard_red_beret soldier_woodland soldier_desert soldier_cap_woodland soldier_olive fighter_afghan paramedic nurse doctor
firefighter ranger. At work: farmer lumberjack worker_tool_belt worker_dungarees mechanic cook pilot_airline pilot_white_shirt racing_driver.
Men: _black_suit _bald_tie _club_suit _waistcoat _white_shirt _checked_shirt _denim_cap _heavy_coat grandfather _blue_shirt _dark_tshirt
_track_jacket _denim_jacket _down_jacket (winter, fur hat) _balding _hood_up _hoodie _beige_sweater _afro _red_top _grey_jacket _dark_shirt _diamond_sweater _sports_jacket _feed_cap (farmer, 62) _miner (full beard, knitted cap, 60)
runner. Women: _red_blazer _navy_suit _skirt_suit _pink_blouse _brown_jacket _long_hair _cardigan
_leather_jacket _pink_blazer _long_cardigan _short_blond _blue_blouse _party_curls _party_blond _parka (winter) _wool_coat (winter, 70).
Children (10): boy_blue_sweater girl_pink_top boy_orange_shirt girl_headscarf. Teenagers: teen_boy_striped (17) teen_girl_hoodie (16). Creatures: creature_tall creature_ape (no words; show little of them; the ape is nearly black: by night he needs a lamp near him or the moon behind him).

**Somebody else**: `./gecam person "a woman of 60 in a raincoat, grey bob" --id aunt_may`, one sentence with age, build, hair and every garment. Eleven minutes later, or when it is her turn, she is in the library, made from
photographs, and does all that is written here. What makes a good sentence, whose outline she gets, what to do about mistakes: `./gecam help person`. Adults only, invented ones; no badges or brands of real firms.

**doing** (until told otherwise): stand wait guard patrol wander pace jog smoke drink phone write read film work fix search push direct_traffic
sit sit_table sit_nervous crouch kneel lie sleep dance dance_wild cheer clap lean lean_rail arms_folded hands_in_pockets shiver cry stagger argue
present surrender cower, and every name of `act` below (`doing: 'wave'`). Later as well: `joe.doing = 'patrol'` begins at once, and after an order he goes on with it (not with a posture); null ends it. For `sit` give the seat as `at`: `{ at: sofa.position, facing: 180, doing: 'sit' }`.
`lean`: with back, shoulder or hips against the wall, car or counter within a step; wait, smoke, drink, phone and stand do so by themselves where one is right there. It ends when that drives off or is gone.

**Orders.** Everything returns something to wait for: `yield joe.goTo([3, -2])` in a `g.run(function* () {...})`. A new order replaces the old one.
```ts
joe.goTo([3, -2]);  joe.goTo(car, { run: true, near: 2 });  joe.follow(g.player, { distance: 1.5 });  joe.flee(bear, { until: 30 });  joe.stop();
joe.say('Did you hear that?');  joe.say('Get back!', { mood: 'angry', loud: true });  joe.say('Copy.', { radio: true });   // lips, hands, caption, voice; near others he waits for a pause (`over: true` does not)
joe.lookAt(bear);  joe.lookAt([0, 1.4, -3]);  joe.lookAt(null);  joe.face(180);  joe.face(g.player);     // eyes first, then head, then shoulders; to what is behind him he turns the short way, no further than he must
joe.goTo(hall, { shuts: true });  joe.goTo([0, 4], { facing: bear });                                // shuts the door behind him; backwards, his eyes on the bear
joe.act('wave');  joe.act('dance', { seconds: 12 });  yield june.act('hug', { with: joe });  yield joe.act('knock', { on: door });  joe.crouch = true;   // squats, creeps when he walks
joe.sit(sofa);  joe.act('sit');  joe.goTo([0, 0]);    // on that one, or on the nearest free thing to sit on, across the room if need be ('sit_table': at a table, 'sit_toilet'): six who are told so take six chairs, and where there is none they sit down on the floor, and the journal says so. Gets up by itself for the next order. act('lean'): back or shoulder to a wall, hips to a car or counter; act('lean_rail'): facing a rail, counter or bonnet
joe.hold('torch');  joe.hold('microphone', 'left');  joe.hold(null);  joe.drop();   // any model or mesh: without a `grip` it hangs by its handle or the middle of its top, flat things lie in the hand, a box or a loaf is carried in both arms; `ready = 1` holds it out, joe.holding().add(mesh) puts something on it: its origin is in its middle, +Z is its front
yield june.handTo(walt);  yield walt.handTo(ada, 'letter_envelope');  ada.reach([2.3, 1.3, 4], 'left');   // gives what she holds, or a thing he takes from beside him: both stretch a hand; also to `plane.pilot` at his window. reach: a hand holds the lamp up, there; null: down again
joe.pointAt(bear, { seconds: 2 });  joe.aimAt(target);  joe.ready = 1;  joe.gait('limp');   // seventy ways to walk: `./gecam help moves going`
yield joe.sit(stool);  joe.act('play_piano', { seconds: 30 });   // at `piano_console`, the stool 57 cm before its middle and turned to it: his fingers are on its keys, and they go down. act('strum_guitar', { seconds: 20 }): brings a guitar along, or plays his own ({ thing: guitar })
yield joe.ride(bike);  yield joe.goTo([40, -6]);  joe.act('ride_no_hands', { seconds: 5 });  yield joe.ride(null);   // `const bike = g.props.add('bicycle_city', { at: [4, -3], facing: 90 })`: gets on, rides there, stops with one foot on the ground, gets off and leaves it on its stand. goTo with `run`: up on the pedals; with `near` over 1.5: passes by without braking, for a tour. joe.cycling?.speed
yield joe.goTo([0, -30]);  joe.goTo(boat.spot([1, 3]));  joe.act('call_from_water');   // deep water of g.place.sea() (`gecam help boats`): from a quay or a deck he jumps in, swims there, and climbs out over an edge or a rail; `run: true`: a header and the crawl. Whoever falls in treads water, whoever dies floats. Nobody walks over an edge into deep water by mistake, nor goes through it to another place on the same deck, and from a boat under way they jump only if you say so (`jump_in`, `dive_in`, a goal in the water). All by itself; more of it: `./gecam help moves water`
yield joe.ride(car);  joe.ride(car, 'passenger');  joe.ride(boat, [0, 1.2, 0.4]);   // where one sees it he opens the door, gets in and shuts it, or swings a leg over a motorcycle and takes it off its stand (`{ climbs: false }`: at once); point = where the eyes are; ride(null): gets out
joe.hit(40, from, at);  joe.health = 0;  joe.remove();                              // reacts where hit; at 0 falls and lies as the ground lies
joe.position.copy(g.world.point([3, -2]));  // somewhere else at once
joe.position  joe.heading  joe.speed  joe.alive  joe.talking  joe.mood  joe.busy    // busy: 'walk' 'talk' 'stand' 'down' or the act
joe.joint('head').getWorldPosition(v)     // head neck chest hips leftHand rightHand leftFoot ... ; joint('chest').add(thing) wears it
joe.data.role = 'witness';                // `data` is yours: notes of the game, the engine never looks at it
```
Moods: calm happy angry scared sad tired hurt drunk. `goTo` opens doors, by the knob if he has a hand free and time, and climbs stairs; whoever is held up by people alone, in a hallway, squeezes past them after a second and a half, but not past a guard or a fighter; without a way it goes as near as it can and is done after 5 to 20 s.
**act**: twelve hundred movements, from `wave`, `knock` and `drink` to `salsa_dip` and `carry_wounded`: say what you want to see, `./gecam find somebody slips on ice --kind move --look`, or read all their names: `./gecam help moves`. Until the next order go on: sit sit_table crouch kneel lie
prone surrender cower and all that `stays`. Waving and cheering go to whoever he looks at (`lookAt`), otherwise into the camera.
One hears them as well, without another line: the knock when the knuckles are at the door, a laugh in his or her own voice. `act('knock', { on: door, silent: true })` where your game plays a sound of its own for it.

**An interview**: `interview` holds the microphone out to him while he answers and takes it back for every line of hers; nobody wipes his nose while people talk with him.
```ts
const carol = g.people.add('woman_brown_jacket', { at: [-0.4, -4.9], facing: 20, name: 'Carol Dunn', voice: 'woman_reporter', holds: 'microphone', signed: true });   // camera: 'betacam', station: '6': the number is on its cube
const gene = g.people.add('farmer', { at: [0, -6], facing: 200, name: 'Gene Tully', voice: 'man_southern', signed: true });  carol.interview(gene);                       // null: that was all
g.cam.film(gene, { style: 'news', side: 'front' });          // past her shoulder, the microphone in the picture. Or a stand: g.cam.tripod([1, -2.5], gene); g.cam.zoom(3); each other shot in g.cam.cut(() => ...)
g.run(function* () { yield carol.say('When did you first notice?'); g.ui.caption('Gene Tully', 'Sugar Run Road'); yield gene.say('Monday. I come out for the paper...');
  carol.interview(null); carol.lookAt(g.cam); yield carol.say('Carol Dunn, Channel Six News.'); g.end(); });                  // into the lens. Nobody plays: controls: 'none', `./gecam help game`
```

**When it gets serious** one line is enough, too, and there is a page of its own: `./gecam help people/conflict` (fights, squads, the wounded, police work, something that hunts).
```ts
thug.fight({ against: g.player, weapon: 'revolver' });  girl.fear({ of: thug });  g.people.squad([ruiz, kowal]);  joe.wound({ where: 'leg' });  thug.peace();
dale.suspect({ complies: 0.6, holds: 'phone' });  g.people.order('Police! Hands up!');  g.people.arrest(dale);  ruiz.escort(dale, car);  creature.stalk(g.player);
```

**Crowds**: hundreds for the price of two people: they walk about, half of them in pairs, a third with bags, talk, cheer or sit; a shot scatters them. `look`: what they all face.
```ts
g.people.crowd({ area: { from: [-20, -40], to: [20, -5] }, count: 80, doing: 'walk', ids: ['man_balding', 'woman_cardigan'] });   // or area: { along: [[0, 5], [60, 5]], width: 4 }
const fans = g.people.crowd({ seats, count: 100, look: field });   // on a grandstand: seats = the middles of their tops, [x, y, z]; they sit
fans.userData.tell('cheer');  fans.userData.tell('sit', (at) => at.x > 0);   // all of them or some: a wave is a row of these. 'sit' 'stand' 'cheer' 'clap'; whoever walks about: 'stop' 'go'; 'back': to where he was in the beginning
```
**Only now and then**: Bigfoot at the edge of the trees, a figure at a window. It is not there until the lens can find it, stands half behind a trunk, looks into the lens, and is gone when
somebody comes near or looks away. At night only where light falls, so it comes nearer (a torch: 6 to 15 m); at windows with nets only while it is dark outside and a lamp burns behind it.
```ts
const foot = g.people.add('creature_ape', { at: [0, 0] }).appear({ from: 14, to: 30, seconds: 6, every: 30 });  foot.on('seen', () => dale.say('There!'));   // and 'gone'; foot.show(): soon; foot.leave(60)
girl.appear({ at: house.windows });     // or places of yours: { at: [[4, 2.8, -6]], times: 1 }
```
Your own body: `g.player.walk({ as: 'police_vest', name: 'Reyes', voice: 'man_gravel' })`; `g.player.person` is that person: film it, give it things, let it speak; its `face` turns you.
Filmed by somebody else (`g.cam.film`, a tripod): whoever follows, stands or walks about keeps out of the line from the lens to the face it films.
Mistakes people make: more than 12 full people near the camera (use a crowd behind them) or 12 different ids (each up to 28 MB of graphics memory; the same id again is
free and wears other colours); children in violent parts (refused, shots pass them by); `act` in every `update` step (call it once); no ground under `at`.
