# g.people - people who walk, talk, look, act, fight and fear

```ts
const joe = g.people.add('ranger', { at: [4, -8], facing: 90 });      // ids: ./gecam find <words> --kind person ; ./gecam look ranger
g.people.add('guard_old', { at: [0, -20], doing: 'guard', name: 'Walt', voice: 'old_man_slow', mood: 'tired' });
```
Options: `at` (place), `facing` (heading or place), `name` (shown in captions), `mood`, `health` (100), `doing`, `voice` (fits the body by itself),
`seed` (other clothes). The first of an id wears what `look` shows, every further one other colours. They breathe, blink, look at people and
into the lens, step round each other and make room for you, and turn their heads to whoever speaks. Do nothing for that.

**Who there is** (`_x` stands for `man_x` or `woman_x`). In uniform: police_patrol police_vest police_detective police_swat police_blue_shirt
guard_old guard_woman guard_red_beret soldier_woodland soldier_desert soldier_cap_woodland soldier_olive fighter_afghan paramedic nurse doctor
firefighter ranger. At work: farmer lumberjack worker_tool_belt worker_dungarees mechanic cook pilot_airline pilot_white_shirt racing_driver.
Men: _black_suit _bald_tie _club_suit _waistcoat _white_shirt _checked_shirt _denim_cap _heavy_coat grandfather _blue_shirt _dark_tshirt
_track_jacket _denim_jacket _balding _hood_up _hoodie _beige_sweater _afro _red_top _grey_jacket _dark_shirt _diamond_sweater _sports_jacket
runner teen_boy_striped. Women: _red_blazer _navy_suit _skirt_suit teen_girl_hoodie _pink_blouse _brown_jacket _long_hair _cardigan
_leather_jacket _pink_blazer _long_cardigan _short_blond _blue_blouse _party_curls _party_blond.
Children: boy_blue_sweater girl_pink_top boy_orange_shirt girl_headscarf. Creatures: creature_tall creature_ape (no words; show little of them).

**doing** (until told otherwise): stand wait guard patrol wander pace jog smoke drink phone write read film work fix search push direct_traffic
sit sit_table sit_nervous crouch kneel lie sleep dance dance_wild cheer clap lean_rail arms_folded hands_in_pockets shiver cry stagger argue
present surrender cower. For `sit` give the seat as `at`: `{ at: sofa.position, facing: 180, doing: 'sit' }`.

**Orders.** Everything returns something to wait for: `yield joe.goTo([3, -2])` in a `g.run(function* () {...})`. A new order replaces the old one.
```ts
joe.goTo([3, -2]);  joe.goTo(car, { run: true, near: 2 });  joe.follow(g.player, { distance: 1.5 });  joe.flee(bear, { until: 30 });  joe.stop();
joe.say('Did you hear that?');  joe.say('Get back!', { mood: 'angry', loud: true });  joe.say('Copy.', { radio: true });   // lips, hands, caption, voice
joe.lookAt(bear);  joe.lookAt([0, 1.4, -3]);  joe.lookAt(null);  joe.face(180);     // eyes first, then head, then shoulders
joe.act('wave');  joe.act('dance', { seconds: 12 });  joe.act('smoke', { loop: true });  joe.crouch = true;   // squats, creeps when he walks
joe.sit(sofa);  joe.goTo([0, 0]);                                                   // sits down; gets up by itself for the next order
joe.hold('torch');  joe.hold('microphone', 'left');  joe.hold(null);  joe.drop();   // any model or mesh: without a `grip` it hangs from the fingers by its handle or the middle of its top, flat things lie in the hand
joe.pointAt(bear, { seconds: 2 });  joe.aimAt(target);  joe.ready = 1;  joe.gait('limp');   // gaits: cool stroll proud heavy old sad rushed drunk hurt limp zombie march tactical followed dark pockets phone carry
joe.ride(car);  joe.ride(car, 'passenger');  joe.ride(boat, [0, 1.2, 0.4]);         // in a seat, hands on the wheel; point = where the eyes are; ride(null): gets out
joe.hit(40, from, at);  joe.health = 0;  joe.remove();                              // reacts where hit; at 0 falls and lies as the ground lies
joe.position  joe.heading  joe.speed  joe.alive  joe.talking  joe.mood  joe.busy    // busy: 'walk' 'talk' 'stand' 'down' or the act
joe.joint('head').getWorldPosition(v)     // head neck chest hips leftHand rightHand leftFoot ... ; joint('chest').add(thing) wears it
```
Moods: calm happy angry scared sad tired hurt drunk. `goTo` opens doors and climbs stairs; without a way it goes as near as it can and is done after 5 to 20 s.
**act** names: wave wave_long wave_help cheer cheer_wild clap dance dance_wild laugh shrug nod shake_head point present argue quarrel+quarrel_back
look_around scratch_head cough breathe wait pace shiver stagger hands_in_pockets arms_folded lean_rail smoke drink phone write read take_picture
film work fix search pick_up use push knock listen_at_door try_door direct_traffic look_with_torch throw climb ladder reload stand_up get_up fall
scared cry upset punch jab fight box threaten scratch signal; until the next order: sit sit_table sit_nervous crouch crouch_talk kneel lie
surrender surrender_kneel cower shield. Waving and cheering go to whoever he looks at (`lookAt`), otherwise into the camera.

**Fighting and fear**: one line, then leave them alone.
```ts
thug.fight({ against: g.player, weapon: 'revolver', skill: 0.4, courage: 0.5 });   // done: gave up (hands up, mood 'calm') or dead. weapon: ./gecam find gun
thug.fight({ against: squad, hold: true, from: [9, -30] });   // runs in from there; at his post he ducks, comes up to shoot, shifts his place
girl.fear({ of: thug });   thug.peace();                      // peace() ends either from outside: weapon down, free for orders
```
They see 70 m by day, at night 4 m plus 20 m per lux on you (three times that with your torch on), 75 degrees to either side, less when you crouch; hear steps at
6 m, running at 18 m, shots at 60 m (`g.people.noise(point, 0.5)`); warn for 2 s (`warns: false`: ambush), take cover, reload, search. `skill` 0 .. 0.5 .. 1: 20, 40, 70 %
hits at 10 m. `courage`: aimed at from near by they give up after 3 s at 0, 13 s at 0.4, never above 0.65; two or three hits are enough up to 0.8.
**Squads**: soldiers, police, a gang; with the player, somebody else or nobody (`leader: null`) at the head. They need no further code.
```ts
const team = g.people.squad([marlow, deets, doc], { leader: g.player, weapon: 'rifle' });   // follow him, two ahead in his picture; formation: 'wedge' 'file' 'stack'
yield team.goTo([0, -40]);  yield team.hold();  yield team.attack(foes);  yield team.enter(house, { first: 'leader' });  team.follow();  team.ceaseFire();
team.on('contact', (enemy, by) => {});    // also 'hit' 'down' 'up' 'clear' (who);  team.contact  team.standing.length  team.say('Move!', { loud: true })
```
Under fire some run to the next cover while the others shoot; they call out what they see, never shoot through you, each other or bystanders, make way in
corridors, catch up unseen, and help their wounded. A partner is a squad of one.
**Wounded**: `joe.wound({ where: 'leg', bleeds: 75 })` lies there and calls; `joe.help(doc)`, or you hold `interact` beside him. `joe.holdsOut = 90`: what would kill him wounds him.

**Crowds**: hundreds for the price of two people: they walk about, talk, cheer or sit; a shot scatters them. `look`: what they all face.
```ts
g.people.crowd({ area: { from: [-20, -40], to: [20, -5] }, count: 80, doing: 'walk', ids: ['man_balding', 'woman_cardigan'] });   // or area: { along: [[0, 5], [60, 5]], width: 4 }
```
Your own body: `g.player.walk({ as: 'police_vest' })`; `g.player.person` is that person: film it, give it things, let it speak.
Mistakes people make: more than 12 full people near the camera (use a crowd behind them) or 12 different ids (each 28 MB of graphics memory; the same id again is
free and wears other colours); children in violent parts (refused, shots pass them by); `act` in every `update` step (call it once); no ground under `at`.
