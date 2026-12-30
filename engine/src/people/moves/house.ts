import { set } from './kinds.ts';

/** At home: doors, seats, bed, kitchen, housework, small things in the hand. */
export const HOUSE = set('house', {
  knock: { m: 'm_knock_door', about: 'knocks on a door and waits', also: 'knock knocking front door visitor visit delivery police neighbour', needs: 'door', before: 'walk', after: 'wait open_door' },
  listen_at_door: { m: 'm_listen_door', loops: true, about: 'listens at a door, ear to the wood', also: 'eavesdrop spy overhear listen secret behind the door', needs: 'door', code: "joe.act('listen_at_door', { seconds: 7 })", after: 'open_door' },
  try_door: { m: 'm_try_door_inwards', about: 'tries a locked door: takes the handle, pushes, gives up', also: 'locked door rattle handle stuck shut closed', needs: 'door', after: 'knock kick_in_door' },
  use: { m: 'use_object', upper: true, about: 'reaches out and presses or turns something: switch, button, handle', also: 'use press button push touch interact activate operate elevator bell doorbell lever' },
  sit: { m: 'm_sit_down_chair_01', f: 'f_sit_down_chair_01', stays: true, travels: true, then: ['m_sit_chair_idle_neutral_01', 'f_sit_chair_idle_neutral_01'], needs: 'seat', about: 'sits down on what is behind him, or else on the nearest seat within two steps, and stays seated', also: 'sit seat take a seat chair sofa bench couch sit down', code: 'yield joe.sit(chair)', before: 'walk', after: 'stand_up talk drink' },
  sit_table: { m: 'm_sit_down_chair_01', f: 'f_sit_down_chair_01', stays: true, travels: true, then: ['m_sit_table_idle_neutral_01', 'f_sit_table_idle_neutral_01'], needs: 'seat table', about: 'sits at a table or desk, arms on it', also: 'desk table office dinner restaurant sit at a desk school', before: 'walk', after: 'eat write stand_up' },
  sit_nervous: { m: 'm_sit_down_chair_01', f: 'f_sit_down_chair_01', stays: true, travels: true, then: ['m_sit_chair_idle_nervous_01', 'f_sit_chair_idle_neutral_01'], needs: 'seat', about: 'sits and cannot keep still', also: 'nervous anxious fidget interrogation waiting room suspect restless', before: 'walk', after: 'stand_up' },
  stand_up: { m: 'm_sit_stand_up_chair_01', f: 'f_sit_stand_up_chair_01', travels: true, needs: 'seat', about: 'gets up from a seat', also: 'get up rise from a chair leave stand', code: 'yield joe.sit(chair); yield 1; yield joe.act(\'stand_up\')', before: 'sit', after: 'walk' },
  lie: { m: 'lie_down', stays: true, travels: true, about: 'lies down on the back and stays', also: 'lie down lay rest ground floor bed sunbathe', after: 'get_up' },
  pick_up: { m: 'pickup_table', about: 'takes something from a table', also: 'take grab pick up table counter object item', needs: 'table thing', before: 'walk' },
  drink: { m: 'm_drink_drinking', upper: true, loops: true, thing: 'can', about: 'drinks from a glass or can', also: 'drink sip beer soda cola glass water thirsty beverage', code: "joe.act('drink', { seconds: 9 })" },
  phone: { m: 'm_cell_phone_talk_01', upper: true, loops: true, thing: 'handset', about: 'talks on the telephone', also: 'phone telephone call calling talk receiver ring answer', code: "joe.act('phone', { seconds: 9 })" },
  read: { m: 'm_documents_idle', loops: true, about: 'leans over papers on a table', also: 'read reading documents papers study plan map map table desk look at', needs: 'table', code: "joe.act('read', { seconds: 9 })" },
  write: { stands: true, m: 'm_documents_note', upper: true, loops: true, thing: 'pad', hand: 'left', about: 'writes on a pad', also: 'write writing notes taking notes notebook clipboard reporter detective waiter order ticket', code: "joe.act('write', { seconds: 9 })" },
});
