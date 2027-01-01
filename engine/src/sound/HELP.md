# g.sound - what the camera's microphone hears

There is no mixing desk. Things have their real loudness where they are; the microphone on the camera picks them up with distance, walls, doors,
echo, doppler, wind and the hand on the camera, and a gain control that pumps puts them on tape. You say **what** sounds and **where**.

**Comes by itself**: footsteps of everybody (by surface and pace), what people do (`joe.act('knock', ...)`, `clap`, `cough`, `hammer`), falls, knocks and rolling things, the voices of `person.say`, engines, tyres, horns
and sirens of vehicles, the noise of one's own car thrown back by walls, tunnels and the lorry one goes past (and less wind right behind somebody), the cabin of a car or an aircraft from inside, water (as soon as the lens is in a `g.place.sea` all that sounds above it is dull and far, a screw or a splash down there less so, and it presses on the microphone), shots and hits, rain by where one stands (open sky, roof, car), wind, thunder after its lightning, the breath of a frightened
or running camera holder, rooms and tunnels that ring, tape hiss, dropouts with `g.cam.glitch`. And hands: a `player.usable` with the label 'Search ...'
rustles while its button is held; 'Open the drawer', 'Close the fridge', 'Take the pills' and the like sound when used, unless the game plays something there.

```ts
g.sound.ambience('forest_night');                       // always set one: silence is what gives a scene away. null = none
g.sound.ambience('old_house', { seconds: 4, gain: 1.3 });          // fades over; outdoor sounds come muffled through walls by themselves
g.sound.play('branch_snap', { at: [-30, -20] });        // at a place, a person, a vehicle or an object (then it moves along; for a point you move yourself { at: { position: p } })
g.sound.play('tape_insert');                            // without `at`: in the hands of whoever films
const ring = g.sound.play('phone_ring_old', { at: phone }); ring.stop();   // what `find` says "loops" of goes on until stop(fade); { loop: false } plays it once. Also ring.gain, ring.rate, ring.done
g.sound.play('tape_rewind', { start: 6 });              // begins 6 s into it; music and speak() know that as well
g.sound.contact('hit', 'wood', point, 0.8);             // 'step' 'hit' 'scrape' 'drop' of a surface; strength 0.35 soft .. 1 hard
const e = g.sound.engine('truck', lorry); e.rpm = 1800; e.load = 0.7;      // vehicles do this themselves; e.stop()
g.sound.music('music_tension');                         // laid over the programme: titles, credits, scores, jingles; null fades it out
g.sound.music('music_night_drive', { from: car });      // from a small loudspeaker in the scene
g.sound.level                                           // 0 silent .. 1 deafening at the camera: for things that listen
```
Find sounds with `./gecam find --kind sound door`. Shots are `shot_<weapon>`; far away they turn into the right distant thump by themselves.

**Ambiences** forest_night forest_day country_day country_night suburb_day suburb_night city city_day city_night highway desert_wind mountain_wind
sea_shore open_sea below_deck harbour jungle_day summer_heat airfield_day race_day stadium_crowd playground_day swimming_pool building_site war_far war_near road_tunnel train_station
Indoors: house house_clock old_house damp_basement office_day office_night tv_newsroom police_station hospital_ward school_hall restaurant_busy
bar_crowded party_house factory_hall warehouse_empty airport_terminal subway_ride bus_ride airliner_cabin
**Music** music_tension music_newsroom (sting) music_race_video music_small_town music_war_report music_training_video music_nature_film music_night_drive

**Engines** car sports_car race_car truck bus tank motorcycle chopper_bike dirt_bike moped golf_cart boat outboard chainsaw bush_plane transport_plane warbird jet jet_fighter
helicopter helicopter_army, or exactly: family4 sport4 turbo4 turbo6 boxer4 rotary flat6 police8 muscle8 stock8 race10 diesel6 electric (silent at rest). `rpm` is the crank's; for jets
per cent, for helicopters the rotor's (about 390).

## Voices
```ts
const ray = g.people.add('ranger', { at: [4, -12], voice: 'man_gravel' });       // without `voice` one is chosen by sex and age
yield ray.say('Did you hear that?');                                             // waits until it is spoken; lips and captions included
yield ray.say('Get in the car!', { mood: 'scared', loud: true });                // mood and loud change how it is acted, not only how loud
yield ray.say('[whisper] It is right behind you.');
yield g.sound.speak('All units, stand by.', { voice: 'woman_dispatcher', radio: true });   // radio: 'police' (= true) 'aircraft' 'army' 'phone' 'megaphone' 'intercom' 'tv' 'far'
```
**Who**: man man_young man_gravel man_deep man_southern man_british man_japanese man_russian man_latino old_man_slow soldier pilot announcer_tv
announcer_race narrator woman woman_young woman_warm woman_dispatcher woman_reporter woman_british woman_japanese old_woman boy_teen girl_teen boy girl
(`./gecam find --kind voice`). Several people with a plain voice such as 'man' each get a throat of their own.

**Where**: `at` a person, thing or place; who is far off or in another room raises his voice by himself, up to 40 m. Without `at` it is the one who holds the camera.
**On the radio**: `joe.say('Copy.', { radio: true })`, also `phone`, `intercom` ...: the player turns his set up until he understands it, over full throttle, rain and the ringing after a
shot, by himself. A set that lies there (`at`, over 1.6 m away: an answering machine, a tape recorder) is heard from its place, as loud as it takes; `radio: 'far'` breaks up and stays hard to understand.
**Turns**: one speaks at a time, people and radio alike, from whichever `g.run`, as far as the camera hears them (40 m). Next is who spoke up close to it, then who came first. A line is dropped only when
others talk on for 6 s after the one it waited for: never with `must: true`, nor the player's. He does not wait to shout (`loud`). `over: true` talks over the others: for talk in the background.
**A crew's microphone**: whom `g.cam.film(dale, { style: 'cops' | 'news' | 'documentary' })` follows on `betacam` or `film16color` wears one under the shirt: voice, whispers, breath and cloth stay close wherever he goes (`mic: false`: none). Who holds the model 'microphone' talks into that.
**Over the programme**, `over: true`: commentators and narrators sit in a booth or studio, after the microphone; the recording goes down 8 dB under them. One speaks at a
time: a line waits for the last one, or breaks in with `interrupt: true`. 'narrator', 'announcer_tv' and 'announcer_race' do it without being told, unless they get an `at`.
```ts
const ken = { voice: 'announcer_race', over: true, name: 'Ken' }, buddy = { voice: 'man_southern', over: true, name: 'Buddy' };    // name: for the captions
g.run(function* () { yield g.sound.speak('And here they come!', { ...ken, loud: true }); yield g.sound.speak('Look at that blue car go.', buddy); });
if (g.sound.booth === 0) g.sound.speak('Two laps to go.', ken);        // booth: seconds of talk still to come; small remarks wait for silence, old news is wrong
if (crash) g.sound.speak('Trouble! Big trouble in turn one!', { ...ken, loud: true, interrupt: true });
g.sound.music('music_nature_film', { over: true }); yield g.sound.speak('At night, the valley belongs to the crickets.', { voice: 'narrator' });    // the score ducks
```

**How**: mood 'calm' 'happy' 'angry' 'scared' 'sad' 'tired' 'hurt' 'drunk', `loud`, and in the text [whisper] [laugh] [chuckle] [sigh] [gasp] [groan] [sniff]
[cough] [clear throat]. Write as people talk: short, broken off, "I'm", "don't", "uh", "I mean". English only; names and numbers as they are spoken ("two eleven").

Voices are rendered on this machine from your source: `./gecam build` and `test` do it by themselves, `./gecam voices games/x` at once. It finds out who speaks, through
variables, small helpers, tables (`{ who: 'dale', text: '...' }`) and conditions (`if (p.name === 'Dale')`). It follows a property by its name: what a menu offers and what is said should not both be called `o.text`. What it cannot tell, and sentences nobody would say like that, it lists
before it renders anything, once: change them, or give the command again and it goes on. Name a line without a speaker once: `g.sound.prepare(text, { voice })`. Every line is
listened to and said again in other ways until it is understood. A `[whisper]` of whoever holds the camera is soft
beside his own steps: give it `gain: 2`, and look with `./gecam sound` how far it stands above the rest. **Write
sentences out in full**: lists and `say(left > 1 ? 'Two left.' : 'One left.')` work, `say(`${left} left`)` only as far as the autopilot said it; the rest is a murmur.
260 short lines are ready-made: `grep announcer_race library/voices/phrases.json`. Keep `games/<name>/voices` with the game.

## Checking without ears
`./gecam sound games/x --from 5 --to 20` writes sound.wav and a picture, and tells what was heard, which lines can be understood, what drowns the others and what helps; and what was played and nobody hears, how far away it is, what stands between, and which gain would do.

Mistakes people make: no ambience at all; `gain: 5` to make something frightening (move it nearer instead: the gain control only clips); music from the first
second to the last; a sound that matters while an engine roars; a loop that nobody ever stops; play() in every step (`play` and `shot` say so).
