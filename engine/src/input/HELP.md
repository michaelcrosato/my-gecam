# g.input - controls

`controls: 'walk' | 'shooter' | 'drive' | 'fly' | 'camera'` in game() gives finished controls for pad, keyboard + mouse and touch, with
the buttons players of that genre expect, rebinding, and prompts that follow the device in use. The engine reads **everything in the table that is not
in bold**: moving, using, guns, driving, flying, the camera's zoom and night shot. What is **bold** is yours to read.

| preset | actions (pad / keys) |
|---|---|
| walk | move, look, run (L3/Shift), crouch (circle/C), jump (cross/Space), interact (square/E), light (up/F), zoom (L2 R2/wheel), nightShot (triangle/N), **notes** (touchpad/Tab) |
| shooter | move, look, fire (R2/click), aim (L2/right click), reload (square/R), interact, jump, crouch, sprint (L3/Shift), lean (left right/Q E), melee, grenade, **gadget** (L1/X), nextWeapon, light (up/T), **map** (touchpad/Tab) |
| drive | steer, throttle (R2/W), brake (L2/S), handbrake (cross/Space), shiftUp, shiftDown (R1 L1/E Q), headlights (square/F), horn (L3/H), camera (triangle/V), lookBack, glance, reset |
| fly | stick, throttle (L2 R2/S W), rudder (L1 R1/A D), glance, **fire**, **missile**, zoom (R3), airbrake, boost, gear (down/G), flaps (up/F), camera |
| camera | move, look, zoom (L2 R2/wheel), **record** (R1/click), autoFocus (L1), focus, iris, whiteBalance, interact, steady (circle/C), light, nightShot, run |

```ts
actions: {                                             // in game(): add your own, or change one
  shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout' },
  tune: { type: 'axis', pad: { minus: 'left', plus: 'right' }, keys: { minus: '1', plus: '2' }, label: 'Tune' },   // a phone shows own buttons, and one own axis
}
if (g.input.consume('shout')) ...      // once per press: use this in update()
g.input.held('aim')                    // while down            g.input.heldSeconds('fire')
g.input.value('zoom')                  // axis -1..1            g.input.vector('move')  // { x, y }, y forward
g.input.rumble({ strong: 0.8, weak: 0.4, seconds: 0.15 });      // one bump;  g.input.hum('engine', 0.1, 0.3) keeps going until 0, 0
g.input.device                         // 'pad' 'kbm' 'touch'
```
Pad names: cross circle square triangle L1 R1 L2 R2 L3 R3 up down left right options create touchpad. Every action needs both `pad` and
`keys` (null leaves one out on purpose); two actions on one button are an error. In texts write `{interact}` and the player sees the
right picture: `g.ui.tell('Hold {crouch} to hide')`. In autopilot() press actions, not buttons: `pad.press('interact')`.

DualSense extras (only once the player switched them on in Settings; everything must work without):
```ts
import { TriggerEffect } from 'gecam/input/index.ts';
const ds = g.input.dualsense;
if (ds.on) { ds.trigger('R2', TriggerEffect.weapon({ from: 2, to: 5, strength: 6 })); ds.light(1, 0.16, 0); }   // 0..1 each
```
