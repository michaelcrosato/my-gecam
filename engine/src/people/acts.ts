import type { Arms } from './stance.ts';

/** Every movement with a plain name. `m`/`f`: clips for men and women. */
export interface Act {
  m: string; f?: string;
  /** Leaves the legs to walking and standing. */
  upper?: boolean;
  /** Goes on by itself: looping it looks right. */
  loops?: boolean;
  /** For somebody who stands: it ends as soon as he walks off. */
  stands?: boolean;
  /** A way to stand, see stance.ts: hands somewhere, everything else as he always stands. */
  stance?: Arms;
  /** Leans on what is near while he stands so. */
  leans?: boolean;
  /** Stays in the last pose until something else is asked for. */
  stays?: boolean;
  /** Enter and stay: another clip that loops once the first is over. */
  then?: [m: string, f?: string];
  from?: number; to?: number; speed?: number;
  /** Also: hands in the air, squat depth 0..1. */
  up?: number; low?: number;
  /** Moves the body along the ground as recorded. */
  travels?: boolean;
  mood?: string;
  /** Meant for somebody: turns to whoever he looks at, otherwise to a camera this near. */
  shows?: number;
  about: string;
}
export const ACTS: Record<string, Act> = {
  // with people
  wave: { shows: 25, m: 'm_wave_01', f: 'f_wave_01', upper: true, about: 'waves' },
  wave_long: { shows: 25, m: 'm_wave_02', f: 'f_wave_01', upper: true, about: 'waves for some time' },
  wave_help: { shows: 60, m: 'wave_help', upper: true, about: 'waves both arms over the head: here! help!' },
  cheer: { shows: 9, m: 'm_cheer_04', f: 'f_cheer_03', loops: true, about: 'cheers' },
  cheer_wild: { shows: 9, m: 'm_cheer_02', f: 'f_cheer_01', loops: true, about: 'jumps and cheers like a fan' },
  clap: { stands: true, m: 'm_claphands_01', f: 'f_claphands_01', upper: true, loops: true, about: 'claps' },
  dance: { m: 'm_dancing_neutral', f: 'f_dancing_neutral', loops: true, about: 'dances, calm' },
  dance_wild: { m: 'm_dancing_silly', f: 'f_dancing_cool', loops: true, about: 'dances, showing off' },
  laugh: { m: 'm_gestic_laugh_loud', f: 'f_gestic_laugh_loud', upper: true, about: 'laughs out loud' },
  shrug: { shows: 5, m: 'm_gestic_shrug_01', f: 'f_gestic_shrug_01', upper: true, about: 'shrugs' },
  nod: { m: 'm_gestic_listen_accept_01', f: 'f_gestic_listen_accept_01', upper: true, about: 'nods' },
  shake_head: { m: 'm_gestic_listen_deny_01', upper: true, about: 'shakes the head' },
  point: { m: 'm_gestic_presentation_left_01', upper: true, from: 0.6, to: 5, about: 'points something out at one side' },
  present: { shows: 25, stands: true, m: 'm_moderate_01', f: 'f_moderate_01', upper: true, loops: true, about: 'speaks to an audience or camera, without words' },
  argue: { stands: true, m: 'argue', upper: true, about: 'argues with big gestures' },
  quarrel: { m: 'quarrel_a', about: 'has a quarrel (quarrel_back is the other person)' },
  quarrel_back: { m: 'quarrel_b', about: 'the other half of quarrel' },
  // alone
  look_around: { m: 'm_idle_look_around_01', f: 'f_idle_look_around_01', about: 'looks round' },
  scratch_head: { m: 'm_idle_scratch_head_01', about: 'scratches the head' },
  cough: { m: 'm_idle_cough_01', upper: true, about: 'coughs' },
  breathe: { m: 'm_idle_breathe_01', f: 'f_idle_breathe_01', loops: true, about: 'out of breath, hands low' },
  wait: { m: 'm_idle_waiting_01', f: 'f_idle_waiting_01', loops: true, about: 'waits, bored' },
  hands_in_pockets: { stance: 'pockets', m: 'idle_hands_in_pockets', upper: true, stands: true, loops: true, about: 'stands with hands in the pockets' },
  hand_in_pocket: { stance: 'pocket', m: 'idle_hands_in_pockets', upper: true, stands: true, loops: true, about: 'stands with one hand in the pocket' },
  arms_folded: { stance: 'folded', stands: true, m: 'idle_arms_folded', upper: true, loops: true, about: 'stands with folded arms' },
  thumbs_in_belt: { stance: 'belts', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with the thumbs in the belt' },
  hand_on_hip: { stance: 'hip', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with a hand on the hip' },
  hands_on_hips: { stance: 'hips', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with both hands on the hips' },
  hands_in_front: { stance: 'front', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with one hand over the other before the belt' },
  hands_behind: { stance: 'back', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with the hands behind the back' },
  hold_arm: { stance: 'arm', m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'stands with one hand on the other arm' },
  lean: { leans: true, m: 'm_idle_neutral_01', upper: true, stands: true, loops: true, about: 'leans with back, shoulder or hips on what is within reach: a wall, a car, a counter; where there is nothing he just stands' },
  lean_rail: { m: 'idle_rail', loops: true, about: 'steps up to a rail, counter or bonnet within reach and leans on it; without one the hands go into the pockets' },
  pace: { m: 'pacing', travels: true, about: 'paces up and down' },
  shiver: { m: 'cold_shiver', loops: true, about: 'hugs himself, cold' },
  stagger: { m: 'm_idle_drunk_01', loops: true, about: 'sways, drunk' },
  // things
  smoke: { m: 'smoke_drink', upper: true, to: 4.6, loops: true, about: 'smokes' },
  drink: { m: 'm_drink_drinking', upper: true, loops: true, about: 'drinks from a glass or can' },
  phone: { m: 'm_cell_phone_talk_01', upper: true, loops: true, about: 'talks on the telephone' },
  write: { stands: true, m: 'm_documents_note', upper: true, loops: true, about: 'writes on a pad' },
  read: { m: 'm_documents_idle', loops: true, about: 'leans over papers on a table' },
  take_picture: { m: 'm_take_picture', upper: true, about: 'takes a photograph' },
  film: { m: 'film_camcorder', upper: true, loops: true, about: 'films with a camcorder' },
  work: { m: 'm_work_mid', loops: true, about: 'works with both hands at chest height: machine, shelf, engine' },
  fix: { m: 'kneel_fix', from: 0.7, to: 4.5, loops: true, about: 'kneels and works on something on the ground' },
  search: { m: 'search_ground', about: 'searches the ground, squats, picks about' },
  pick_up: { m: 'pickup_table', about: 'takes something from a table' },
  use: { m: 'use_object', upper: true, about: 'reaches out: switch, button, handle' },
  push: { m: 'push_loop', loops: true, about: 'pushes something heavy' },
  knock: { m: 'm_knock_door', about: 'knocks on a door' },
  listen_at_door: { m: 'm_listen_door', loops: true, about: 'listens at a door' },
  try_door: { m: 'm_try_door_inwards', about: 'tries a handle, pushes the door' },
  direct_traffic: { m: 'direct_traffic', loops: true, about: 'directs traffic: stop, come on' },
  look_with_torch: { m: 'flashlight_look', about: 'shines a torch about' },
  throw: { m: 'throw_overhand', about: 'throws overhand' },
  climb: { m: 'climb_1m', travels: true, about: 'gets up onto something 1 m high' },
  ladder: { m: 'ladder_up_down', about: 'climbs a ladder and comes down' },
  // down
  sit: { m: 'm_sit_down_chair_01', f: 'f_sit_down_chair_01', stays: true, travels: true, then: ['m_sit_chair_idle_neutral_01', 'f_sit_chair_idle_neutral_01'], about: 'sits down on what is behind, or else on the nearest seat within two steps, and stays seated' },
  sit_table: { m: 'm_sit_down_chair_01', f: 'f_sit_down_chair_01', stays: true, travels: true, then: ['m_sit_table_idle_neutral_01', 'f_sit_table_idle_neutral_01'], about: 'sits at a table or desk, arms on it' },
  sit_nervous: { m: 'm_sit_down_chair_01', f: 'f_sit_down_chair_01', stays: true, travels: true, then: ['m_sit_chair_idle_nervous_01', 'f_sit_chair_idle_neutral_01'], about: 'sits, cannot keep still' },
  stand_up: { m: 'm_sit_stand_up_chair_01', f: 'f_sit_stand_up_chair_01', travels: true, about: 'gets up from a seat' },
  crouch: { m: 'm_crouch_in', f: 'f_crouch_in', from: 0.6, stays: true, speed: 1.5, then: ['m_crouch_idle', 'f_crouch_idle'], about: 'squats down and stays' },
  crouch_talk: { m: 'm_crouch_gestic', stays: true, loops: true, about: 'squats and explains, as to a child or over evidence' },
  kneel: { m: 'kneel_fix', from: 0, to: 1.3, stays: true, about: 'goes down on one knee and stays' },
  lie: { m: 'lie_down', stays: true, travels: true, about: 'lies down on the back and stays' },
  get_up: { m: 'getup_back', travels: true, about: 'gets up from lying on the back' },
  prone: { m: 'go_prone', speed: 1.7, stays: true, travels: true, about: 'goes down on the belly, arms out, and stays: "On the ground!"' },
  get_up_front: { m: 'getup_front', travels: true, about: 'gets up from lying on the belly' },
  fall: { m: 'fall_back', travels: true, stays: true, about: 'slips, lands on the back, stays down' },
  // trouble
  surrender: { m: 'm_idle_neutral_02', f: 'f_idle_neutral_02', stays: true, loops: true, up: 1, about: 'hands up' },
  surrender_kneel: { m: 'kneel_fix', from: 0, to: 1.3, stays: true, up: 1, about: 'down on the knees with hands up' },
  cower: { m: 'duck_cover', to: 1.7, stays: true, about: 'drops to a squat, arms over the head, and stays there' },
  shield: { m: 'cower_dodge', about: 'backs off, shields the head' },
  scared: { m: 'scared_look', loops: true, about: 'glances about, hugs himself' },
  cry: { m: 'crying', loops: true, about: 'cries, face in the hands' },
  upset: { m: 'upset', loops: true, about: 'throws up the arms, cannot believe it' },
  punch: { m: 'punch_cross', about: 'one punch' },
  jab: { m: 'punch_jab', about: 'one quick punch' },
  fight: { m: 'punching', loops: true, about: 'throws a series of punches' },
  box: { m: 'boxing', loops: true, about: 'boxes' },
  threaten: { m: 'threaten_raise', stays: true, from: 0.8, about: 'threatens with a raised thing' },
  scratch: { m: 'zombie_scratch', about: 'lunges and scratches: monsters' },
  signal: { m: 'signal_advance', upper: true, about: 'silent hand signals to those behind' },
  fire_once: { m: 'pistol_fire', upper: true, about: 'fires a handgun once' },
};
/** Walks with a character, for `person.gait(name)` and moods. */
export const GAITS: Record<string, [m: string, f?: string]> = { normal: ['walk_relaxed'], cool: ['m_walk_cool_01'], stroll: ['m_walk_stroll_01', 'f_walk_slow_01'], proud: ['walk_proud'], heavy: ['walk_heavy'], old: ['walk_old'], sad: ['walk_depressed'], rushed: ['walk_rushed'], drunk: ['m_walk_drunk'], hurt: ['m_walk_bruised', 'f_walk_injured'], limp: ['walk_limp'], zombie: ['walk_zombie'], pockets: ['walk_hands_in_pockets'], march: ['march_loop'], dark: ['walk_in_the_dark'], followed: ['walk_followed'], tactical: ['walk_swat'], carry: ['walk_carry'], phone: ['walk_phone'] };
