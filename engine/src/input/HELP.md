# g.input - controls

`controls: 'walk' | 'shooter' | 'drive' | 'fly' | 'camera'` in game(), or two of them (below), or `'none'` for a scene that is only watched (`help game`), gives finished controls for pad, keyboard + mouse and touch, with
the buttons players of that genre expect, rebinding, and prompts that follow the device in use. The engine reads **everything in the table that is not
in bold**: moving, using, guns, driving, flying, the camera's zoom and night shot. What is **bold** is yours to read.

| preset | actions (pad / keys) | free for yours |
|---|---|---|
| walk | move, look, run (L3/Shift), crouch (circle/C), jump (cross/Space), interact (square/E, click), light (up/F), zoom (L2 R2/wheel), nightShot (triangle/N), **notes** (touchpad or create/Tab) | L1 R1 R3 down left right |
| shooter | move, look, fire (R2/click), aim (L2/right click), reload (square/R), interact (hold square/F), jump, crouch, sprint (L3/Shift), lean (left right/Q E), melee (R3/V), grenade (R1/G), **gadget** (L1/X), nextWeapon (triangle/wheel), light (up/T), **map** (touchpad or create/Tab) | down |
| drive | steer, throttle (R2/W), brake (L2/S: held at a standstill it goes backwards), handbrake (cross/Space: holds it there), shiftUp, shiftDown (R1 L1/E Q), headlights (square/F), horn (L3/H), camera (triangle/V), lookBack (circle/C), glance (right stick/mouse), reset (create/R) | R3 up down left right touchpad |
| fly | stick, throttle (L2 R2/S W), rudder (L1 R1/A D), glance (right stick/numpad), **fire** (cross/click), **missile** (circle/Space), zoom (R3/right click), airbrake (square/B: wheel brakes, in a jet the air brake too), boost (L3/Shift: full power, afterburner), gear (down/G), flaps (up/F), camera (triangle/C) | left right create touchpad |
| camera | move, look, zoom (L2 R2/wheel), **record** (R1/click), autoFocus (L1/right click), focus (left right/1 2), iris (down up/3 4), whiteBalance (create/B), interact (cross/E), steady (circle/C), light (triangle/F), nightShot (square/N), run (L3/Shift) | R3 touchpad |

```ts
actions: {                                             // in game(): add your own, or change one
  shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout', mode: 'foot' },   // in a car H is the horn
  tune: { type: 'axis', pad: { minus: 'left', plus: 'right' }, keys: { minus: '1', plus: '2' }, label: 'Tune' },   // a phone shows own buttons, four or so (`phone: false`: not this one; `interact` pops up where it is offered), and one own axis
  film: { type: 'button', pad: 'R1', keys: 'R', label: 'Record', phone: { icon: 'record', first: true } },   // on a phone: this picture (a name of the table, or a line of your own, 'M4 12H20M12 4V20'), and right under the thumb
}
g.input.relabel('film', 'Stop')        // what it does from now on: in prompts, lists and on the phone; null: as above
if (g.input.consume('shout')) ...      // once per press: use this in update()
g.input.held('aim')                    // while down            g.input.heldSeconds('fire')
g.input.value('zoom')                  // axis -1..1            g.input.vector('move')  // { x, y }, y forward
g.input.rumble({ strong: 0.8, weak: 0.4, seconds: 0.15 });      // one bump;  g.input.hum('engine', 0.1, 0.3) keeps going until 0, 0
g.input.device                         // 'pad' 'kbm' 'touch'
```
Pad names: cross circle square triangle L1 R1 L2 R2 L3 R3 up down left right options create touchpad (that one only together with another, `['touchpad', 'create']`: many controllers have none). Every action needs both `pad` and
`keys` (null leaves one out on purpose); two actions on one button are an error. In texts write `{interact}` and the player sees the
right picture: `g.ui.tell('Hold {crouch} to hide')`. That is true everywhere: on a controller and on a phone a tap of crouch, steady, run or sprint switches it, a longer press holds it (`toggle: 'pad'`). In autopilot() press actions, not buttons: `pad.press('interact')`.
`{throttle}` shows both keys and `{stick}` all four. For one of them name the way: `{throttle+}` `{throttle-}` for the ends of an axis, `{stick.back}` `.forward` `.left` `.right` for a stick (`.up` `.down`
for the view): 'Hold {throttle+}, then pull {stick.back}' reads W and the upper arrow on a keyboard, R2 and the stick with an arrow on a pad. Pulled back, an aircraft's nose rises, and so it does with that key.

With `controls: 'none'` and actions of your own a phone has your first stick under the left thumb (or a second axis), the first axis as a lever, your buttons, and a `look` of yours on the bare glass.
**A phone** lets the finger that holds a button look round with it, and at the wheel one on the bare glass. It shows the buttons your game reads and none that would do nothing: Jump only after `g.player.walk({ jump: true })`, Grenade only while he carries one, gear and flaps only where the aircraft has them.
**Settings** has all that players want to change, for the device in hand: buttons, speeds, vibration, hold or press for crouching, aiming and running, a phone's buttons on the left or larger, camera shake, flashes, captions, volumes, and
Flying help on / off where they fly: their choice goes before `assist` on the aircraft. "Back to normal" on each page goes back to what a player starts with.

**On foot and at the wheel in one game**: one of walk, shooter, camera and one of drive, fly.
```ts
controls: ['shooter', 'drive'],                        // the first one also decides the look of the titles
build(g) {
  const car = g.vehicles.add('police_us', { at: [6, 20], facing: 90 });
  g.player.boards(car, { views: ['driver', 'bonnet', 'chase'] });       // he may take it. More: in, out (other words; out: null: he stays in until your code calls g.player.walk()), when: () => s.keys
  g.player.walk({ at: [0, 12] });                      // or g.player.drive(car): he begins in the seat
},
autopilot(g, s, pad) { if (!s.done) { if (pad.board(null)) pad.walkTo(s.door); } else if (pad.board(car)) pad.drive(road.route); }
```
Beside the driver's door the prompt says "Get in", once it stands "Get out", both on the button for `interact`; he steps out where there is room. `g.player.vehicle` says where he is. His own
camera changes over with a cut; a cameraman, or the dashcam if he has a body (`as`), goes on filming. In a scene of yours `g.player.walk()`, `drive(car)` and `fly(plane)` do the same.
Buttons, prompts and a phone's layout follow at once, and each set keeps the buttons players know, also where both have the name (`zoom`, `fire`). Only what lies on `interact` moves: headlights
to up / F (shooter: T), shiftUp shiftDown to X Z (not with shooter), airbrake to left / B, flaps to V (only with shooter). Reading an action of the other set is no mistake: it rests.
In texts `{zoom}` is the button of the moment, `{zoom@plane}` always that one (one way of it: `{stick@plane.back}`); modes: 'foot' 'car' 'plane'. Under `actions` a change stays where the action is, something new counts in both,
`mode: 'car'` only there, and a list gives each its own: `gadget: [{ type: 'button', pad: 'L1', keys: 'X', mode: 'foot' }, { type: 'button', pad: 'left', keys: 'G', mode: 'car' }]`.

**DualSense**: nothing to do. Triggers push back by themselves with every weapon, pedal and skidding wheel; the light bar is the camera's red lamp, blinks with a reading on the screen (`warn`), beats like a heart when the player is
badly hurt, and turns red and blue near a siren. Players allow it once for all games in their 52in1 settings; everybody else plays without, so nothing may depend on it. Your own on top of that:
```ts
import { TriggerEffect } from 'gecam/input/index.ts';
const ds = g.input.dualsense;                          // does nothing where there is none; ds.on says whether somebody feels it
ds.trigger('R2', TriggerEffect.weapon({ from: 2, to: 5, strength: 6 }));   ds.light(1, 0.16, 0);   // 0..1 each; ds.light(null) gives the bar back to the red lamp. Menus free both, a new run begins without
```
A page never asks for the controller or the microphone. Only for a page of your own elsewhere, never for 52in1: `ownPad: true` in game() lets it open a DualSense itself, over WebHID, when the player says so in Settings.
The browser then asks him which one it is.
