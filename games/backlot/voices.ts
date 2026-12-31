import { CALLED } from './hearing.ts';
import { SAID } from './said.ts';

/** What the people of the studio sound like: from all over the world, as at every studio. Whoever stands in for somebody (`recast`) speaks with the voice of the part. */
const VOICE: Record<string, string> = {
  guard_old: 'old_man_slow', guard_woman: 'woman', police_patrol: 'man_gravel', police_vest: 'man', police_blue_shirt: 'man_latino', police_detective: 'man_gravel', soldier_woodland: 'soldier', soldier_olive: 'soldier', soldier_cap_woodland: 'man_southern', soldier_desert: 'soldier', nurse: 'woman_warm', paramedic: 'man_young', doctor: 'man_british',
  man_black_suit: 'man_deep', man_bald_tie: 'man_deep', man_club_suit: 'man_latino', man_waistcoat: 'man_british', man_white_shirt: 'man_young', man_checked_shirt: 'man_southern', man_denim_cap: 'man_gravel', man_heavy_coat: 'man_russian', man_blue_shirt: 'man', man_dark_tshirt: 'man_latino', man_track_jacket: 'man_young', man_denim_jacket: 'man', man_balding: 'man_british',
  man_hood_up: 'man_young', man_hoodie: 'man_young', man_beige_sweater: 'man', man_afro: 'man_young', man_red_top: 'man_young', man_grey_jacket: 'man_british', man_dark_shirt: 'man_russian', man_diamond_sweater: 'man_gravel', man_sports_jacket: 'pilot', man_down_jacket: 'man_japanese', man_feed_cap: 'man_southern', man_miner: 'man_southern', runner: 'man_young', grandfather: 'old_man_slow', farmer: 'man_southern',
  lumberjack: 'man_deep', worker_tool_belt: 'man', worker_dungarees: 'man_latino', mechanic: 'man_gravel', cook: 'woman_warm', racing_driver: 'man_russian', ranger: 'man_gravel', firefighter: 'man', pilot_airline: 'pilot', pilot_white_shirt: 'pilot',
  woman_red_blazer: 'woman_british', woman_navy_suit: 'woman_reporter', woman_skirt_suit: 'woman_british', woman_pink_blouse: 'woman_young', woman_brown_jacket: 'woman', woman_long_hair: 'woman_young', woman_cardigan: 'woman_warm', woman_leather_jacket: 'woman', woman_pink_blazer: 'woman_reporter', woman_long_cardigan: 'woman_warm', woman_short_blond: 'woman_young', woman_blue_blouse: 'woman_reporter',
  woman_party_curls: 'woman_young', woman_party_blond: 'woman', woman_parka: 'woman_warm', woman_wool_coat: 'old_woman',
};
export const voiceOf = (id: string): string | undefined => VOICE[id];

/**
 * Every line of every scene with the voice that says it: so the tools know what to record, and everything is there before anybody opens his mouth. The table is written by `node tools/moves/said.mjs`, which plays all scenes and listens; again after a change of what is said.
 */
export function prepare(g: { sound: unknown }): void { const s = g.sound as { prepare(text: string, o: object): void }; for (const [text, voice, mood, loud, radio] of SAID) s.prepare(text, { voice, mood, loud, radio }); for (const [text, how] of CALLED) s.prepare(text, how); }
