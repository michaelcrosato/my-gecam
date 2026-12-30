import { set } from './kinds.ts';

/** Standing about: with whom nothing happens, and what he does with his hands meanwhile. */
export const STANDING = set('standing', {
  stand: { about: 'just stands there: on one leg, hands where such people keep them, looks about, breathes', also: 'idle stand still nothing default rest neutral pose', order: true, code: 'joe.stop()' },
  look_around: { m: 'm_idle_look_around_01', f: 'f_idle_look_around_01', about: 'looks round', also: 'look about search watch scan lost curious lookout surroundings' },
  scratch_head: { m: 'm_idle_scratch_head_01', about: 'scratches the head', also: 'confused puzzled think wonder itch clueless' },
  cough: { m: 'm_idle_cough_01', upper: true, about: 'coughs', also: 'cough sick ill cold flu smoke smoker choke clear throat' },
  breathe: { m: 'm_idle_breathe_01', f: 'f_idle_breathe_01', loops: true, about: 'is out of breath, hands low', also: 'exhausted tired pant panting winded after running catch breath', before: 'run jog' },
  wait: { m: 'm_idle_waiting_01', f: 'f_idle_waiting_01', loops: true, about: 'waits, bored', also: 'waiting bored impatient bystander queue line stand around bus stop' },
  hands_in_pockets: { stance: 'pockets', m: 'idle_hands_in_pockets', upper: true, stands: true, loops: true, about: 'stands with hands in the pockets', also: 'casual pockets relaxed cold' },
  hand_in_pocket: { stance: 'pocket', m: 'idle_hands_in_pockets', upper: true, stands: true, loops: true, about: 'stands with one hand in the pocket', also: 'casual pocket relaxed' },
  arms_folded: { stance: 'folded', stands: true, m: 'idle_arms_folded', upper: true, loops: true, about: 'stands with folded arms', also: 'crossed arms cross arms sceptical stern unimpressed defensive bouncer guard' },
  thumbs_in_belt: { stance: 'belts', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with the thumbs in the belt', also: 'cowboy sheriff cop belt tough' },
  hand_on_hip: { stance: 'hip', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with a hand on the hip', also: 'sassy annoyed impatient model pose' },
  hands_on_hips: { stance: 'hips', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with both hands on the hips', also: 'akimbo proud coach boss superman' },
  hands_in_front: { stance: 'front', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with one hand over the other before the belt', also: 'polite usher funeral bodyguard security bouncer' },
  hands_behind: { stance: 'back', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with the hands behind the back', also: 'at ease guard soldier teacher officer museum' },
  hold_arm: { stance: 'arm', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with one hand on the other arm', also: 'shy insecure uncomfortable timid' },
  lean: { leans: true, m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, needs: 'wall', about: 'leans with back, shoulder or hips on what is within reach: a wall, a car, a counter; where there is nothing he just stands', also: 'lean against wall relaxed cool waiting loiter corner', code: "joe.act('lean', { seconds: 8 })", before: 'walk', after: 'smoke' },
  lean_rail: { m: 'idle_rail', loops: true, needs: 'rail', about: 'steps up to a rail, counter or bonnet within reach and leans forward on it; without one the hands go into the pockets', also: 'lean forward railing balcony bridge bar counter fence look down', code: "joe.act('lean_rail', { seconds: 8 })" },
  shiver: { m: 'cold_shiver', loops: true, about: 'hugs himself, cold', also: 'freezing cold shiver winter snow shake frozen' },
  stagger: { m: 'm_idle_drunk_01', loops: true, about: 'sways, drunk', also: 'drunk drunken guy tipsy sway dizzy wobble hungover', before: 'walk_drunk' },
  smoke: { m: 'smoke_drink', upper: true, to: 4.6, loops: true, thing: 'cigarette', about: 'smokes', also: 'cigarette smoking smoker cigar puff break', code: "joe.act('smoke', { seconds: 12 })", before: 'lean', after: 'cough' },
});
