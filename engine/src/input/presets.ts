// Default controls by genre. Spread one and add, change or drop actions:
//   createInput({ actions: { ...presets.shooter(), shout: { type: 'button', pad: 'down', keys: 'H' } } })
// Pads follow current PlayStation habits. Keys follow what PC games of the genre ship with; REPORT.md names the games. On foot the arrows walk as well: some play with them, and so does 52in1's harness.
import type { ActionDef } from './actions.ts';

const make = <const T extends Record<string, ActionDef>>(t: T): T => t;

export const presets = {
  /** On foot with a camera in hand: horror, exploration, home video. */
  walk: () => make({
    move: { type: 'vector', pad: 'leftStick', keys: 'WASD+arrows', label: 'Move' },
    look: { type: 'look', pad: 'rightStick', mouse: true, speed: 130, label: 'Look' },
    run: { type: 'button', pad: 'L3', keys: 'Shift', toggle: 'pad', label: 'Run' },
    crouch: { type: 'button', pad: 'circle', keys: ['C', 'Ctrl'], toggle: 'pad', label: 'Crouch' },
    jump: { type: 'button', pad: 'cross', keys: 'Space', label: 'Jump' },
    interact: { type: 'button', pad: 'square', keys: ['E', 'MouseLeft'], label: 'Use' },
    light: { type: 'button', pad: 'up', keys: 'F', label: 'Light' },
    zoom: { type: 'axis', pad: { minus: 'L2', plus: 'R2' }, keys: { minus: 'WheelDown', plus: 'WheelUp' }, label: 'Zoom' },
    nightShot: { type: 'button', pad: 'triangle', keys: 'N', label: 'Night shot' },
    notes: { type: 'button', pad: ['touchpad', 'create'], keys: 'Tab', label: 'Notes' },
  }),
  /** Police, war, tactical. R2 fires a little into the pull, so a weapon trigger effect can break first. */
  shooter: () => make({
    move: { type: 'vector', pad: 'leftStick', keys: 'WASD+arrows', label: 'Move' },
    look: { type: 'look', pad: 'rightStick', mouse: true, gyro: true, speed: 190, label: 'Look' },
    fire: { type: 'button', pad: 'R2', keys: 'MouseLeft', pressPoint: 0.35, label: 'Fire' },
    aim: { type: 'button', pad: 'L2', keys: 'MouseRight', label: 'Aim' },
    reload: { type: 'button', pad: 'square', keys: 'R', on: { pad: 'tap' }, label: 'Reload' },
    interact: { type: 'button', pad: 'square', keys: 'F', on: { pad: 'hold' }, label: 'Use' },
    jump: { type: 'button', pad: 'cross', keys: 'Space', label: 'Jump' },
    crouch: { type: 'button', pad: 'circle', keys: ['C', 'Ctrl'], toggle: 'pad', label: 'Crouch' },
    sprint: { type: 'button', pad: 'L3', keys: 'Shift', toggle: 'pad', label: 'Sprint' },
    lean: { type: 'axis', pad: { minus: 'left', plus: 'right' }, keys: { minus: 'Q', plus: 'E' }, rise: 0.15, fall: 0.12, label: 'Lean' },
    melee: { type: 'button', pad: 'R3', keys: 'V', label: 'Melee' },
    grenade: { type: 'button', pad: 'R1', keys: 'G', label: 'Grenade' },
    gadget: { type: 'button', pad: 'L1', keys: 'X', label: 'Gadget' },
    nextWeapon: { type: 'button', pad: 'triangle', keys: 'WheelDown', label: 'Next weapon' },
    previousWeapon: { type: 'button', pad: null, keys: 'WheelUp', label: 'Previous weapon' },
    light: { type: 'button', pad: 'up', keys: 'T', label: 'Light' },
    map: { type: 'button', pad: ['touchpad', 'create'], keys: ['Tab', 'M'], label: 'Map' },
  }),
  /** Cars. Keys ramp up like a foot on a pedal and hands on a wheel; the pad's triggers are used as they are. */
  drive: () => make({
    steer: { type: 'axis', pad: 'leftStick.x', keys: { minus: ['A', 'Left'], plus: ['D', 'Right'] }, rise: 0.35, fall: 0.16, curve: 1.5, label: 'Steer' },
    throttle: { type: 'axis', pad: 'R2', keys: { plus: ['W', 'Up'] }, rise: 0.18, fall: 0.1, label: 'Accelerate' },
    brake: { type: 'axis', pad: 'L2', keys: { plus: ['S', 'Down'] }, rise: 0.14, fall: 0.08, label: 'Brake' },
    handbrake: { type: 'button', pad: 'cross', keys: 'Space', label: 'Handbrake' },
    shiftUp: { type: 'button', pad: 'R1', keys: 'E', label: 'Gear up' },
    shiftDown: { type: 'button', pad: 'L1', keys: 'Q', label: 'Gear down' },
    headlights: { type: 'button', pad: 'square', keys: 'F', label: 'Lights' },
    horn: { type: 'button', pad: 'L3', keys: 'H', label: 'Horn' },
    camera: { type: 'button', pad: 'triangle', keys: ['V', 'Tab'], label: 'Camera' },
    lookBack: { type: 'button', pad: 'circle', keys: 'C', label: 'Behind' },
    glance: { type: 'vector', pad: 'rightStick', keys: null, mouse: 'stick', label: 'Look around' },
    reset: { type: 'button', pad: 'create', keys: 'R', label: 'Reset' },
  }),
  /** Aircraft. stick.y is nose up, stick.x rolls right; throttle moves the lever, it is not the lever itself. */
  fly: () => make({
    stick: { type: 'vector', pad: 'leftStick', keys: 'arrows', mouse: 'stick', pull: true, curve: 1.5, label: 'Pitch and roll' },
    throttle: { type: 'axis', pad: { minus: 'L2', plus: 'R2' }, keys: { minus: 'S', plus: 'W' }, label: 'Throttle' },
    rudder: { type: 'axis', pad: { minus: 'L1', plus: 'R1' }, keys: { minus: 'A', plus: 'D' }, rise: 0.25, fall: 0.15, label: 'Rudder' },
    glance: { type: 'vector', pad: 'rightStick', keys: { up: 'Numpad8', down: 'Numpad2', left: 'Numpad4', right: 'Numpad6' }, label: 'Look around' },
    fire: { type: 'button', pad: 'cross', keys: 'MouseLeft', label: 'Fire' },
    missile: { type: 'button', pad: 'circle', keys: 'Space', label: 'Missile' },
    zoom: { type: 'button', pad: 'R3', keys: 'MouseRight', label: 'Zoom' },
    airbrake: { type: 'button', pad: 'square', keys: 'B', label: 'Wheel brakes' },
    boost: { type: 'button', pad: 'L3', keys: 'Shift', label: 'Full power' },
    gear: { type: 'button', pad: 'down', keys: 'G', label: 'Gear' },
    flaps: { type: 'button', pad: 'up', keys: 'F', label: 'Flaps' },
    camera: { type: 'button', pad: 'triangle', keys: 'C', label: 'Camera' },
  }),
  /** The player is the camera operator. L2 and R2 are the zoom rocker: a light pull zooms slowly. */
  camera: () => make({
    move: { type: 'vector', pad: 'leftStick', keys: 'WASD+arrows', label: 'Move' },
    look: { type: 'look', pad: 'rightStick', mouse: true, gyro: true, speed: 90, curve: 2.2, label: 'Pan and tilt' },
    zoom: { type: 'axis', pad: { minus: 'L2', plus: 'R2' }, keys: { minus: 'WheelDown', plus: 'WheelUp' }, curve: 1.6, label: 'Zoom' },
    record: { type: 'button', pad: 'R1', keys: 'MouseLeft', label: 'Record' },
    autoFocus: { type: 'button', pad: 'L1', keys: 'MouseRight', label: 'Focus' },
    focus: { type: 'axis', pad: { minus: 'left', plus: 'right' }, keys: { minus: '1', plus: '2' }, rise: 0.4, fall: 0.1, label: 'Focus near / far' },
    iris: { type: 'axis', pad: { minus: 'down', plus: 'up' }, keys: { minus: '3', plus: '4' }, rise: 0.4, fall: 0.1, label: 'Iris' },
    whiteBalance: { type: 'button', pad: 'create', keys: 'B', label: 'White balance' },
    interact: { type: 'button', pad: 'cross', keys: 'E', label: 'Use' },
    steady: { type: 'button', pad: 'circle', keys: ['C', 'Ctrl'], toggle: 'pad', label: 'Kneel' },
    light: { type: 'button', pad: 'triangle', keys: 'F', label: 'Light' },
    nightShot: { type: 'button', pad: 'square', keys: 'N', label: 'Night shot' },
    run: { type: 'button', pad: 'L3', keys: 'Shift', toggle: 'pad', label: 'Run' },
  }),
  /** Nobody plays: a scene that is only watched. What the game adds itself is all there is to press. */
  none: () => make({}),
} as const;
