# g.people - people who walk, talk, look, act, fight and fear

```ts
const joe = g.people.add('ranger', { at: [4, -8], facing: 90 });      // ids: ./gecam find <words> --kind person ; ./gecam look ranger
g.people.add('guard_old', { at: [0, -20], doing: 'guard', name: 'Walt', voice: 'old_man_slow', mood: 'tired' });
```
Options: `at` (place), `facing` (heading or place), `name` (shown in captions), `mood`, `health` (100), `doing`, `voice` (fits the body by itself),
`seed` (other clothes). The first of an id wears what `look` shows, every further one other colours. They breathe, blink, look at people and
into the lens, shift their weight, step round each other and round you, and turn their heads to whoever speaks. Do nothing for that.

**Who there is** (`_x` stands for `man_x` or `woman_x`). In uniform: police_patrol police_vest police_detective police_swat police_blue_shirt
guard_old guard_woman guard_red_beret soldier_woodland soldier_desert soldier_cap_woodland soldier_olive fighter_afghan paramedic nurse doctor
firefighter ranger.
At work: farmer lumberjack worker_tool_belt worker_dungarees mechanic cook pilot_airline pilot_white_shirt racing_driver.
Men: _black_suit _bald_tie _club_suit _waistcoat _white_shirt _checked_shirt _denim_cap _heavy_coat grandfather _blue_shirt _dark_tshirt
_track_jacket _denim_jacket _balding _hood_up _hoodie _beige_sweater _afro _red_top _grey_jacket _dark_shirt _diamond_sweater _sports_jacket
runner teen_boy_striped.
Women: _red_blazer _navy_suit _skirt_suit teen_girl_hoodie _pink_blouse _brown_jacket _long_hair _cardigan _leather_jacket _pink_blazer
_long_cardigan _short_blond _blue_blouse _party_curls _party_blond. Children: boy_blue_sweater girl_pink_top boy_orange_shirt girl_headscarf.

**doing** (until told otherwise): stand wait guard patrol wander pace jog smoke drink phone write read film work fix search push direct_traffic
sit sit_table sit_nervous crouch kneel lie sleep dance dance_wild cheer clap lean_rail arms_folded hands_in_pockets shiver cry stagger argue present surrender.
For `sit` give the seat as `at`: `{ at: sofa.position, facing: 180, doing: 'sit' }`.

**Orders.** Everything returns something to wait for: `yield joe.goTo([3, -2])` in a `g.run(function* () {...})`. A new order replaces the old one.
```ts
joe.goTo([3, -2]);  joe.goTo(car, { run: true, near: 2 });  joe.follow(g.player, { distance: 1.5 });  joe.flee(bear, { until: 30 });  joe.stop();
joe.say('Did you hear that?');  joe.say('Get back!', { mood: 'angry', loud: true });  joe.say('Copy.', { radio: true });   // lips, hands, caption, voice
joe.lookAt(bear);  joe.lookAt([0, 1.4, -3]);  joe.lookAt(null);  joe.face(180);     // eyes first, then head, then shoulders
joe.act('wave');  joe.act('dance', { seconds: 12 });  joe.act('smoke', { loop: true });
joe.sit(sofa);  joe.goTo([0, 0]);                                                   // sits down; gets up by itself for the next order
joe.hold('torch');  joe.hold('microphone', 'left');  joe.hold(null);  joe.drop();   // any model; rifles take both hands
joe.pointAt(bear, { seconds: 2 });  joe.aimAt(target);  joe.ready = 1;  joe.gait('limp');   // gaits: cool stroll proud heavy old sad rushed drunk hurt limp zombie march tactical
joe.ride(car);  joe.ride(car, 'passenger');  joe.ride(boat, [0, 1.2, 0.4]);         // in a seat, hands on the wheel; point = where the eyes are; ride(null): gets out
joe.hit(40, from, at);  joe.health = 0;  joe.remove();                              // reacts where hit; at 0 falls and lies as the ground lies
joe.position  joe.heading  joe.speed  joe.alive  joe.talking  joe.mood  joe.busy    // busy: 'walk' 'talk' 'stand' 'down' or the act
joe.joint('head').getWorldPosition(v)     // head neck chest hips leftHand rightHand leftFoot ... ; joint('chest').add(thing) wears it
```
Moods: calm happy angry scared sad tired hurt drunk. They show in face, stance, pace, idle and talk.

**act** names. People: wave wave_long wave_help cheer cheer_wild clap dance dance_wild laugh shrug nod shake_head point present argue quarrel+quarrel_back.
Alone: look_around scratch_head cough breathe wait pace shiver stagger hands_in_pockets arms_folded lean_rail. Things: smoke drink phone write read
take_picture film work fix search pick_up use push knock listen_at_door try_door direct_traffic look_with_torch throw climb ladder reload.
Waving, cheering and presenting go to whoever he looks at (`lookAt`), otherwise into the camera; speakers turn to the nearest listener.
Down: sit sit_table sit_nervous stand_up crouch crouch_talk kneel lie get_up fall. Trouble: surrender surrender_kneel cower shield scared cry upset
punch jab fight box threaten scratch signal. Sitting, lying, kneeling, cowering and surrender last until the next order.

**Minds**: one line, then leave them alone.
```ts
thug.fight({ against: [g.player], weapon: 'revolver', skill: 0.4, courage: 0.5 });   // weapon: any id from ./gecam find gun
girl.fear({ of: thug });
```
Fighters see (view cone, distance, light, nothing solid between), hear steps and shots, warn first (`warns: false` for ambushes), take cover, lean
out, fire in bursts, reload, hunt where they last saw you, help each other. `skill` 0..1 is aim and reaction. `courage`: below 0.4 they run
or give up when aimed at from near by, around 0.6 once they are hit, from 0.85 on they fight to the end. A hit in the arm can cost them the gun. `hold: true` keeps them at their post. An attacker's mood is 'angry'; whoever has given up is 'calm', hands up,
and `fight(...)`/`fear(...)` is `done`. `g.people.noise(point, 0.5)` makes them listen up (1 = a shot, heard at 60 m).

**Crowds**: hundreds for the price of two people. They walk about, stand and talk in groups, cheer, sit; a shot scatters them.
```ts
g.people.crowd({ area: { from: [-20, -40], to: [20, -5] }, count: 80, doing: 'walk', ids: ['man_denim_jacket', 'woman_cardigan', 'man_balding'] });
g.people.crowd({ area: { along: [[0, 5], [60, 5]], width: 4 }, count: 120, doing: 'cheer', look: [30, 0], ids: [...] });   // look: what they all face
```
**Your own body**: `g.player.walk({ as: 'police_vest' })`; `g.player.person` is that person: film it, give it things, let it speak.
**Creatures**: `creature_tall`, `creature_ape` take the same orders (they cannot speak). Show little of them: dark, far, half behind a tree.

Mistakes people make: more than about 12 full people near the camera (use a crowd behind them); more than about 12 different ids in one game
(each takes 28 MB of graphics memory and 0.4 MB of download; the same id again costs next to nothing and wears other colours); children in violent parts (`fight`, `hit`, weapons are
refused, shots pass them by); `act` in every `update` step (it starts anew each time: call it once); no ground under `at`.
