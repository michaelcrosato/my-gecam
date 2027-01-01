import type { Game } from 'gecam';
import { MOVES } from 'gecam/people/moves/index.ts';
import type { Director } from './director.ts';

/** Something the editor upstairs still needs for the studio's reel, in his own words, and which of our people's movements will do. */
export interface Wish { readonly text: string; readonly moves: string; /** The set it belongs to, where that is not the one with most of it. */ readonly at?: string }
export const WISHES: readonly Wish[] = [
  { text: 'Somebody falls, and it hurts', moves: 'slip fall fall_forward fall_headlong belly_flop fall_sideways fall_on_seat knocked_back jump_down_hard collapse lie_unconscious tumble_down_stairs shot_down_wall' }, { text: 'A death that takes its time', moves: 'crawl_wounded' },
  { text: 'Two who like each other', moves: 'hug kiss kiss_cheek arm_round hand_in_hand arm_in_arm dance_slow_together friends_meet cry_on_shoulder' },
  { text: 'A quarrel, hands in the air', moves: 'quarrel quarrel_back quarrel_close argue talk_angry are_you_crazy throw_up_hands shake_by_shoulders' },
  { text: 'Out of a car, like a star', moves: 'get_out get_out_back get_in_back' }, { text: 'A car that will not start', moves: 'push_car under_bonnet change_wheel' },
  { text: 'A door, and nobody opens', moves: 'knock knock_and_listen bang_on_door try_door try_door_pull ring_bell' }, { text: 'Somebody eavesdrops', moves: 'listen_at_door peep peek creep_and_listen hide' },
  { text: 'A fight, and nobody hurt', moves: 'fight punch_face punch_belly kick_belly tackle throw_down wrestle box spar spar_kicks sword_fight swing_stool knock_out shove' },
  { text: 'Somebody very drunk', moves: 'drink_drunk drunk_pick_up rant_drunk sway_drunk walk_drunk stagger stagger_along talk_drunk beckon_drunk' }, { text: 'Hands up!', moves: 'surrender hands_on_head surrender_kneel hands_on_wall hands_on_car prone order' },
  { text: 'Somebody who cannot dance', moves: 'dance_silly dance_shy dance_stiff dance_flagman dance_airplane chicken_dance chicken_dance_together dance_ballerina' }, { text: 'Somebody who can dance', moves: 'dance_cool dance_hard dance_showoff breakdance locking toprock dance_vogue dance_jazz dance_house dance_hiphop moonwalk salsa salsa_dip dance_swing rumba chacha' },
  { text: 'A big fright', moves: 'startle flinch jump_with_fright look_and_jump_back scared gasp afraid_of_mouse' }, { text: 'Bad news', moves: 'hear_bad_news bad_news cry sob break_down sit_crushed sit_down_crushed upset face_in_hand sad' },
  { text: 'Something far too heavy', moves: 'lift_heavy lift_together carry_together carry_heavy_suitcase box_on_top push_crate drag' }, { text: 'Honest work with a tool', moves: 'hammer saw chop_wood dig rake wrench screw paint_wall sand' },
  { text: 'Somebody enjoys his food', moves: 'eat eat_soup eat_sandwich taste yummy kiss_fingers' }, { text: 'The last drink tonight', moves: 'toast down_beer drink drink_bottle pour order_drink asleep_at_table' },
  { text: 'A call that ends badly', moves: 'slam_phone wrong_number answer_phone phone_call quick_call phone_pace', at: 'street' }, { text: 'Somebody waits in vain', moves: 'wait wait_about wait_impatient wait_restless wait_for_bus look_at_watch tap_watch watch_stopped sit_wait' },
  { text: 'A ball in the air', moves: 'throw_ball throw_hard basketball free_throw jump_shot layup pitch throw_pass kick_ball catch_ball catch_high bowling' }, { text: 'Somebody head over heels', moves: 'back_flip front_flip side_flip wall_flip roundoff_flip cartwheel handspring handstand gymnast dive_roll back_walkover' },
  { text: 'Over something, in one go', moves: 'vault leap_over hop_over climb_fence up_and_over clamber_over jump_over climb_over_rail step_over_fence' }, { text: 'Something out of the wood', moves: 'stalk appear walk_ape charge_ape gorilla_charge creep_and_grab loom walk_monster zombie zombie_stagger walk_mummy walk_alien howl' },
  { text: 'A monster on its break', moves: 'take_off_mask put_on_mask fan_face ape_scratch play_monkey play_chicken walk_dinosaur vampire' }, { text: 'A story by the fire', moves: 'ghost_story rest_by_fire warm_hands warm_hands_low poke_fire what_was_that' },
  { text: 'An arrest', moves: 'arrest cuff pat_down escort' }, { text: 'Somebody is saved', moves: 'carry_wounded drag_wounded help_wounded bandage chest_compressions help_up_fallen help_up_floor carry_stretcher shield_other' },
  { text: 'A door that is in the way', moves: 'kick_in_door stack_enter' }, { text: 'A gun, well handled', moves: 'draw aim aim_kneeling fire_once reload take_cover cover_low holster' },
  { text: 'Somebody makes himself pretty', moves: 'comb_hair shave brush_teeth fix_hair straighten_tie tug_cuffs put_on_hat put_on_cap zip_up button_coat stand_vain' }, { text: 'Somebody goes to bed', moves: 'lie_bed sleep' },
  { text: 'Something is cooking', moves: 'chop chop_slowly slice_bread stir_pot stir knead roll_dough whisk wash_up' }, { text: 'Somebody cleans up after us', moves: 'sweep sweep_round mop mop_far vacuum dustpan wipe_table wipe_counter clean_window wash_window' },
  { text: 'He thinks he is alone', moves: 'dance_alone scratch_belly smell_armpit scratch_back flex mime_wall play_robot superhero' }, { text: 'A thief on tiptoe', moves: 'sneak_comic sneak_tiptoe creep_softly creep creep_upright creep_sideways tiptoe' },
  { text: 'A handshake for television', moves: 'shake_hands shake_hands_quick shake_hands_long good_fight high_five low_five' }, { text: 'Applause', moves: 'applaud clap cheer cheer_wild cheer_band crowd_cheer thank_audience bow bow_grand' },
  { text: 'Old, and in no hurry', moves: 'walk_old walk_very_old walk_frail walk_stick stand_old walk_slippers' }, { text: 'Rain, or what passes for it', moves: 'open_umbrella walk_umbrella close_umbrella shield_from_rain walk_against_wind take_shelter' },
  { text: 'Somebody makes music', moves: 'drums conduct_orchestra play_piano play_piano_lively pound_piano play_piano_fast play_guitar dance_conduct' }, { text: 'Love at the wrong moment', moves: 'propose blow_kiss offer_seat last_seat clinch' },
  { text: 'A smoke behind the set', moves: 'smoke light_cigarette', at: 'wood' }, { text: 'One of us, with a camera', moves: 'film film_news film_tripod take_picture press_photos hold_boom clap_slate megaphone frame_shot' },
  { text: 'A salute that never ends', moves: 'keep_saluting' }, { text: 'An officer and his paper', moves: 'write_ticket show_id sobriety_test' }, { text: 'Somebody goes overboard', moves: 'jump_in dive_in drown call_from_water climb_aboard' }, { text: 'Somebody seasick', moves: 'stomach_ache dizzy sick', at: 'tank' }, { text: 'A swim with all his clothes on', moves: 'swim swim_fast swim_on_back float_on_back tread_water' }, { text: 'The opposite of a nap', moves: 'press_ups sit_ups weights jumping_jacks squat_jump punch_bag shadow_box run_on_spot' },
];

/** One of them: which of WISHES, and the set it was drawn for. */
export interface Today { n: number; done: boolean; at: string | null }
/** The list of the day: some of the wishes, each to be found in another corner of the lot if possible. */
export class Shots {
  /** Which of WISHES: their texts are read out of that table where they are shown, so that the list of words finds them. */ readonly today: Today[] = []; /** The one he has chosen from the call sheet: that is what he is after now. */ want: number | null = null; private readonly d: Director;
  constructor(g: Game, d: Director, many = 6) {
    this.d = d; const left = WISHES.map((_, i) => i), rng = (g.rng as any).fork('shots'), used = new Map<string, number>(); for (let round = 0; round < 3 && this.today.length < many; round++) for (let i = left.length; i-- > 0 && this.today.length < many; ) {
      const [n] = left.splice(Math.floor(rng.next() * left.length), 1) as [number], at = this.places(WISHES[n]!), free = at.filter((s) => (used.get(s) ?? 0) <= round); if (!at.length) continue; if (!free.length) { left.push(n); continue; } used.set(free[0]!, (used.get(free[0]!) ?? 0) + 1); this.today.push({ n, done: false, at: free[0]! });
    }
  }
  /** The sets in which something of it is to be seen: where it happens most, first. */
  private places(w: Wish): string[] { const n = new Map<string, number>(); for (const m of w.moves.split(' ')) { const at = MOVES[m] ? this.d.where(m) : null; if (at) { const s = this.d.lot.spots[at.spot]!.set; n.set(s, (n.get(s) ?? 0) + 1); } } if (w.at) n.set(w.at, 99); return [...n].sort((a, b) => b[1] - a[1]).map(([s]) => s); }
  /** A take is in the can: which of today's wishes does it fulfil? */
  takes(moves: readonly string[]): number | null { const x = this.today.find((q) => !q.done && moves.some((m) => WISHES[q.n]!.moves.split(' ').includes(m))); if (!x) return null; x.done = true; return x.n; }
  /** Where the call sheet takes him for it: to a scene of the set it was drawn for, to a written one rather than to a single line of code, and the sooner it happens in it the better. */
  scene(q: Today): { readonly spot: string; readonly scene: number; readonly move: string } | null {
    const { d } = this, had = this.found.get(q); if (had && !d.closed(had.spot)) return had; const moves = WISHES[q.n]!.moves.split(' '); let best: { spot: string; scene: number; move: string } | null = null, least = Infinity;
    for (const [spot, p] of Object.entries(d.programmes)) {
      const s = d.lot.spots[spot], off = (d.closed(spot) ? 50 : 0) + (s?.set === q.at ? 0 : 10); if (!s || off >= least) continue;
      for (const [scene, c] of p.scenes.entries()) { const l = c.moves.split(' '), it = moves.map((m, n) => ({ m, k: l.includes(m) ? l.indexOf(m) * 0.6 + n * 0.01 : Infinity })).sort((a, b) => a.k - b.k)[0]!, k = off + (c.far === undefined ? 0 : 2) + it.k; if (k < least) { least = k; best = { spot, scene, move: it.m }; } }
    }
    if (best) this.found.set(q, best); return best;
  }
  private readonly found = new Map<Today, { spot: string; scene: number; move: string }>(); // the autopilot asks in every step
  get done(): number { return this.today.filter((q) => q.done).length; } get all(): number { return this.today.length; } get next(): number | null { return this.due?.n ?? null; }
  /** What comes next: what he has asked for, or else the first that is still missing. */ get due(): Today | null { const open = this.today.filter((q) => !q.done); return open.find((q) => q.n === this.want) ?? open[0] ?? null; }
}
