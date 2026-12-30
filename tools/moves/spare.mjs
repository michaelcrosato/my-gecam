// What our people have and the catalogue does not name: recordings the engine picks by itself, older ones that a better one has taken the place of, and calls with nothing to see. Each says what to look for instead, and tests/moves-whole.test.ts
// refuses whatever is in neither: who adds a recording or a new call for people writes a record in engine/src/people/moves, or a line here.

/** Recordings that no record names. `by`: the movement of the catalogue in which one sees it, for the engine plays it by itself there. `instead`: the movement that has a better recording of the same. */
export const RECORDINGS = [
  { by: 'walk', of: 'm_walk_slow_01 m_walk_fast_01 f_walk_slow_01 f_walk_fast_01 walk_relaxed', why: 'the pace he walks at' },
  { by: 'run', of: 'm_run_neutral m_run_slow_01 m_run_fast_01 f_run_neutral f_run_fast_01', why: 'the pace he runs at' },
  { by: 'creep', of: 'walk_crouched', why: 'how he goes with `crouch`' },
  { by: 'stand', of: 'm_idle_neutral_03 m_idle_nervous_01 f_idle_nervous_01 idle_old own_stand_m4 own_stand_m5 own_stand_m6 own_stand_f3 own_stand_f4 own_stand_f5', why: 'the ways he stands when he has nothing to do' },
  { by: 'talk', of: 'm_gestic_presentation_left_01 f_gestic_talk_sad_01 own_talk_sad_f own_talk_happy_f own_talk_easy_f own_talk_f3 own_talk_sure_f', why: 'what the hands do while he speaks' },
  { by: 'sit', of: 'own_seat_m2 own_seat_f2', why: 'the ways he sits' }, { by: 'drive', of: 'drive_loop', why: 'the hands on the wheel' }, { by: 'crowd_cheer', of: 'm_cheer_01 f_cheer_01', why: 'a crowd that cheers' }, { by: 'get_up_front', of: 'getup_front', why: 'who was shot down and gets up again' },
  { instead: 'walk_dark', of: 'walk_in_the_dark' }, { instead: 'limp', of: 'walk_limp' }, { instead: 'march', of: 'march_loop' }, { instead: 'walk_backwards', of: 'walk_backwards' }, { instead: 'walk_sad', of: 'walk_depressed' }, { instead: 'walk_pockets', of: 'walk_hands_in_pockets' }, { instead: 'walk_heavy', of: 'walk_heavy' },
  { instead: 'walk_old', of: 'walk_old' }, { instead: 'walk_phone', of: 'walk_phone' }, { instead: 'walk_proud', of: 'walk_proud' }, { instead: 'walk_rushed', of: 'walk_rushed' }, { instead: 'walk_followed', of: 'walk_followed' }, { instead: 'fall', of: 'fall_back' }, { instead: 'prone', of: 'go_prone' }, { instead: 'lie', of: 'lie_down' },
  { instead: 'cower', of: 'cower_dodge duck_cover' }, { instead: 'cry', of: 'crying' }, { instead: 'look_around_wary', of: 'scared_look' }, { instead: 'upset', of: 'upset' }, { instead: 'punch', of: 'punching punch_cross' }, { instead: 'jab', of: 'punch_jab' }, { instead: 'smoke', of: 'smoke_drink' }, { instead: 'wave_help', of: 'wave_help' },
  { instead: 'shiver', of: 'cold_shiver' }, { instead: 'pace', of: 'pacing' }, { instead: 'ladder', of: 'ladder_up_down' }, { instead: 'reload', of: 'pistol_reload' }, { instead: 'throw', of: 'throw_overhand' }, { instead: 'climb', of: 'climb_1m' }, { instead: 'pick_up', of: 'pickup_table' }, { instead: 'write', of: 'm_documents_note' },
];

/** What a game can tell somebody or change about him (`person.`...) and no line of code of the catalogue says so: the movement that shows it, or why there is nothing to see. */
export const CALLS = {
  handTo: { shows: 'hand_over' }, glanceAt: { shows: 'look_at' }, joint: { none: 'only says where a joint is' }, holding: { none: 'only says what he holds' }, remove: { none: 'he is no longer there' },
  mood: { none: 'not a movement of its own: G shows everything in BACKLOT in every mood' }, holdsOut: { none: 'a number: how long somebody wounded lives' }, signed: { none: 'whether the tape may show his face' }, data: { none: 'notes of the game' },
};
