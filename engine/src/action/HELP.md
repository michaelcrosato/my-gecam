# g.player, g.weapons, g.fx - the one who plays, what the hands hold, and what flies, burns and breaks

```ts
import { game } from 'gecam';
export default game({ title: 'UNIT 12', camera: 'hi8', date: '1993-11-12 23:20', weather: 'rain', controls: 'shooter',
  build(g) {
    g.place.forest({ size: 80 });
    g.player.walk({ at: [0, 12], facing: 0, as: 'police_vest' });  g.player.torch.on = true;  g.weapons.give('pistol');
    g.fx.stream('fire', [2, -6], { size: 1.3 });                    // burns, crackles and lights the wood
    const man = g.people.add('man_hoodie', { at: [-1, -9], facing: 0 });
    man.fight({ against: [g.player], weapon: 'revolver', skill: 0.3 });
    return { man };
  },
  update(g, s) { if (!g.player.alive) g.end({ won: false, title: 'OFFICER DOWN' }); else if (!s.man.alive) g.end({ won: true, title: 'SUSPECT DOWN' }); },
  autopilot(g, s, pad) { if (!pad.shoot(s.man)) pad.walkTo(s.man, { near: 4 }); },
});
```
**Player**
```ts
g.player.walk({ at: [0, 4], facing: 0 });   // more: as (then also name, voice), health 100, speed 1.75, run 4.6 (m/s), jump (true: a phone gets a button for it too; false: he cannot), stamina 14 (seconds of running), hits, mercy, heals, sleeves, gloves
g.player.drive(car);  g.player.drive(car, { gears: 'manual' });  g.player.fly(plane);   // gears by the player's choice: choices: { gears: ['Gears', { auto: 'Automatic', hand: 'By hand' }, 'auto'] }; then How to play has the keys
g.player.boards(car);   // he gets in and out himself, at the door, with interact: needs controls for both, ['walk', 'drive'] or ['shooter', 'drive'], all about it in `help input`
g.cam.cut(() => { g.player.walk({ at: [2, 0] }); g.cam.held('hand'); });   // your scene puts him out. What a later walk() does not name stays: wounds, pace, clothes
const open = g.player.usable(door, { label: 'Open', use: () => swing(), hold: 0, reach: 2.1, when: () => !locked });  open.remove();
g.player.torch = { on: true, battery: 1, drain: 1 / 300 };        // hot spot and weak wide light; 10 m clear, 20 m shapes; yellow below 15 %. The light button switches it. With at: 'camera' it is the small lamp on the camcorder (300 lm, wide), and nothing in the hand
g.player.hurt(30, from);  g.player.warp([2, -8], 90);  g.player.frozen = true;  g.player.fear = 0.8;  g.player.lean = 1;   // frozen: a scene is on, and on a phone the controls step aside; fear: trembling, fades; lean stays until you set 0
g.player.pace = 0.6;  g.player.limits({ stay: true, turn: 60, tilt: [-30, 20] });   // slower, under a load, at any time. And held: after walk(), at a window, a desk, in bed he stays and looks so far to either side; the rest goes on. His eyes are 1.6 m above `at` (1.05 when he crouches): [2, -0.4, 3] for a seat
g.player.limits({ along: [[-2.6, 0], [2.6, 0]], turn: [-40, 90] });   // or he goes along a line only: a sill, a ledge, a rail. { turn: 0 }: walks, cannot turn. limits(null) and the next walk() free him
g.player.position  .heading  .pitch  .speed  .health  .alive  .crouching  .lean  .head  .chest  .looking(3)?.object  .person  .vehicle  .carry   // carry: your own list of strings
```
**usable** takes an object, a person or a place, and is gone with it. The prompt shows within `reach` metres, less than 35 degrees off the way the player faces (more where a part of it is nearer: a car beside one), with no wall between, up to 2.2 m higher or lower,
while `when` says so; the best placed one wins. `hold: 2`: the button must be held for 2 s, and the prompt says so. Works from a car too, to every side (`reach` counts from the driver's eyes: 4 for what stands before the bumper); the same button is the way out there, for three seconds after a use and on a mere tap where holding is asked for. Doors of generated houses bring their own, for whoever is on foot.
**What one sees.** Without `as`: two forearms and what they hold; no legs, shadow or reflection, and nothing at all with empty hands. With `as` (any person): own arms and gun from 'chest' and 'head' (there along the sights), own shadow
and reflection, and others can film you. `sleeves` for the two forearms: shirt (default) bare jacket desert woodland olive black denim or '#6b5a44'; `gloves: true`. A body wears its own clothes.
**Wounds.** The player has 100 health and suffers 45 % of the harm listed below. With 'shooter' controls a hit is followed by `mercy: 0.8` seconds in which further bullets do a fifth, and
after `heals: 6` seconds without a wound health comes back within 5 s; 0 turns either off, as in all other games. Five rifle rounds in half a second from 25 m: 47, without mercy 130.
Two hits and you are down, whatever the gun: `g.player.walk({ at: [0, 4], hits: 2 })`; nothing heals then. `g.player.hurt(30)` knows no mercy, it always counts in full.
**Buttons** the engine reads itself: move look run/sprint crouch lean jump interact light fire aim reload melee grenade nextWeapon previousWeapon. Yours: `gadget` (L1 / X) and `map` (touchpad / Tab) in 'shooter', `zoom` `nightShot` `notes` in 'walk':
`if (g.input.consume('gadget')) ...`. Leaning puts head, lens and shots 35 cm to the side, as far as walls allow; under something low whoever has crouched stays down. Controllers get help with aiming: the view slows down over enemies (`g.ui.targets(fn)`, else whoever fights the player).

**Weapons**: hands, recoil, smoke, cartridges, magazines, holes, ricochets, sounds, and a flash that blinds the tape in the dark come by themselves. Needs `controls: 'shooter'`.
```ts
g.weapons.give('shotgun');  g.weapons.give('pistol', { rounds: 3, spare: 0 });   // given twice = more ammunition; several: next weapon changes over
g.weapons.give(null);  g.weapons.current;  g.weapons.inSight;    // empty hands;  { id, rounds, spare } or null;  the person a shot would hit now
g.weapons.onHit((hit, by) => {});                                // every bullet, blow or blast that hits: hit.person .object .surface .point; by === g.player
g.weapons.spares = (who, by) => team.includes(who);              // whom shots, blows and blasts go past: comrades, a hostage, who else plays
g.weapons.fire('rifle', from, to.clone().sub(from), guard);  g.weapons.blast(point, 1);   // a shot from anywhere (fight() does it by itself); an explosion that hurts: 1 hand grenade, 3 a car
```
Rounds, seconds to reload, harm of one shot to a chest at 5/25/100 m (people have 100 health; a head takes three times that, arms and legs half):
pistol 15, 2.2 s, 40/31/13 | revolver 6, 3.9 s, 59/48/23 | smg 30, 2.6 s, 34/29/14 | rifle 30, 2.7 s, 61/58/47 | rifle_ak 30, 3.1 s, 67/63/50 | machine_gun 100, 6.2 s, 63/60/51
rifle_bolt 5, 3.4 s, 114/111/100 (telescope) | shotgun 7, 0.6 s a shell, 133/38/1 | shotgun_hunting 5, 0.7 s a shell, 145/56/3. Smg, rifle, rifle_ak and machine_gun fire while held.
Also: grenade, torch, torch_old, radio, microphone, camcorder, crowbar, bat, extinguisher (fire button: throw, switch, squelch, raise, swing, spray for 14 s; it puts `fire` streams out: within 5 m, aimed at the foot of one, and `fire.rate === 0` when it is out, with `const fire = g.fx.stream('fire', at)`).
Bullets go through glass, cloth, leaves and thin wood. Small props fall over, bottles and glasses break. Standing still, crouching and aiming make shots good; running, fear and rapid
fire spoil them. The gun sinks when running; close to a wall the arms fold by themselves, and the torch keeps lighting it.

**Effects**: all are lit by the lamps, fire and sky of the scene.
```ts
g.fx.burst('dust', point, { size: 2, surface: 'concrete' });     // once; more: direction (default up), count
const s = g.fx.stream('smoke', [4, -9], { size: 1.5, rate: 1 }); // on and on; s.rate = 0.3 thins it, s.stop() ends it; color: '#c8401e' for signal smoke (smoke, steam, dust, exhaust, tyre, splash; burst too)
g.fx.stream('exhaust', car.mount('exhaust'));                    // on an object it follows and blows along the object's +Z
g.fx.mark('blood', hit.point, hit.normal, { size: 0.4 });        // sizes in metres; turn in degrees
g.fx.lens = 0.7;                                                 // rain on the camera's glass, 0..1; it dries when set to 0
```
Kinds: smoke steam dust fire embers sparks muzzle glass splinters blood splash exhaust breath leaves explosion tyre. Size 1 = a camp fire (from afar a point of light, up to 2 km), a metre of dust, a broken pane, a hand grenade.
Marks (usual size): bullet 0.085 (fits what it hits), crack 0.42, scorch 1.6, blood 0.38, footprint 0.3, skid 0.24 wide (one every half metre), oil 0.7. Feet of people and players leave prints in snow, sand and mud by themselves; they never take the place of the 120 footprints a game may lay.
Rain, snow, splashes, dripping roofs, breath in the cold come from the weather (`help sky`), only under open sky. Cars smoke, spark and leave tracks alone.

Mistakes people make: `burst` in every `update` step where a `stream` belongs (room for 4,000 particles) | a target passed as a direction: write `to.clone().sub(from)` | ids only
in variables: write every id once as a plain string, or list it: `assets: ['rifle', 'smg']` | `controls: 'walk'` with a gun: there is no fire button | a pane that should fall out
of its frame must be one mesh with `material.userData.glass = true` and `surface: 'glass'`.
