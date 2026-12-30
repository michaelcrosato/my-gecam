import { set } from './kinds.ts';

/** Going through doors: with the hand on the knob (people/passage.ts). What one does at a door that stays shut is in house.ts. */
export const DOORS = set('house', {
  open_door: { order: true, needs: 'door', about: 'takes a door by the knob, pushes it open and walks through', also: 'open door enter go in come in walk in inside room house push handle knob doorway', code: 'yield joe.goTo([0, -4])', before: 'walk knock unlock_door', after: 'close_door look_around' },
  pull_door: { order: true, needs: 'door', about: 'pulls a door open towards himself, steps round its edge and walks through', also: 'open door pull handle knob enter go out leave exit', code: 'yield joe.goTo([0, -4])', before: 'walk', after: 'close_door' },
  close_door: { order: true, needs: 'door', about: 'goes through a door and shuts it behind him', also: 'close shut door behind leave the room enter go in goes out quietly privacy', code: 'yield joe.goTo([0, -4], { shuts: true })', before: 'open_door', after: 'lean listen_at_door' },
  hold_door: { at: 'moving', opens: 0.94, stays: true, needs: 'door partner', about: 'holds the door open for somebody, lets her go first and comes after', also: 'hold door open for lady after you polite gentleman courtesy let somebody in enter first', code: "joe.act('hold_door', { on: door }); yield 2.6; yield june.goTo([0.2, -4.2]); joe.stop(); yield joe.goTo([-0.7, -3.4])", before: 'walk', after: 'walk close_door' },
});
