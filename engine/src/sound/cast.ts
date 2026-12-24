import type { Mood } from '../contract.ts';

/** How somebody speaks. `air` is a whisper. */
export type Manner = 'calm' | 'loud' | 'scared' | 'sad' | 'air';
/** Sex, age, pitch in hertz, length of the throat (1 = grown man). For the murmur that stands in when a line has no recording. */
type Who = readonly [sex: 'm' | 'f', age: number, pitch: number, throat: number];

/** Every voice a game can name. library/index/sounds.json describes them for `gecam find --kind voice`. */
export const CAST = {
  man: ['m', 34, 118, 1], man_young: ['m', 22, 128, 0.98], man_gravel: ['m', 52, 98, 1.03], man_deep: ['m', 41, 78, 1.08], man_southern: ['m', 47, 112, 1.01], man_british: ['m', 38, 116, 1],
  man_japanese: ['m', 36, 126, 0.97], man_russian: ['m', 45, 100, 1.04], man_latino: ['m', 33, 124, 0.99], old_man_slow: ['m', 78, 132, 1], soldier: ['m', 24, 130, 1], pilot: ['m', 50, 100, 1.03],
  announcer_tv: ['m', 48, 108, 1.03], announcer_race: ['m', 44, 170, 1], narrator: ['m', 60, 102, 1.02],
  woman: ['f', 35, 200, 0.87], woman_young: ['f', 21, 222, 0.85], woman_warm: ['f', 42, 192, 0.87], woman_dispatcher: ['f', 39, 205, 0.87], woman_reporter: ['f', 32, 225, 0.86], woman_british: ['f', 40, 196, 0.87],
  woman_japanese: ['f', 30, 230, 0.84], old_woman: ['f', 76, 188, 0.88], boy_teen: ['m', 15, 150, 0.94], girl_teen: ['f', 15, 235, 0.82], boy: ['m', 8, 285, 0.72], girl: ['f', 7, 300, 0.7],
} as const satisfies Record<string, Who>;
export type VoiceId = keyof typeof CAST;

/** Plain words that mean anybody of that kind: several people who share one are given different throats. */
const KIN: Partial<Record<VoiceId, readonly VoiceId[]>> = { man: ['man', 'man_young'], man_gravel: ['man_gravel', 'man_southern'], woman: ['woman', 'woman_warm', 'woman_young'], boy: ['boy'], girl: ['girl'], soldier: ['soldier', 'man_young'] };
const TUNE = [1, 0.95, 1.055, 0.915, 1.03, 0.97];
/** The nth person with the same voice: which recording, and how much faster and higher it runs. */
export function throatOf(voice: VoiceId, nth: number): { voice: VoiceId; rate: number } { const kin = KIN[voice] ?? [voice]; return { voice: kin[nth % kin.length], rate: TUNE[Math.floor(nth / kin.length) % TUNE.length] }; }

/** Voices that belong over the programme: without a place in the world that is where they are. */
export const OFF = /^(narrator|announcer_tv|announcer_race)$/;
/** Where a voice over the programme is recorded: close to a good microphone in a studio, or with a headset in a commentary booth. */
export type RoomId = 'studio' | 'booth';
export const roomOf = (v: string): RoomId => (v === 'narrator' || v === 'announcer_tv' ? 'studio' : 'booth');

/** Loudness of speech at 1 m, dB SPL. */
export const SPEECH: Record<Manner, number> = { calm: 63, loud: 87, scared: 68, sad: 58, air: 49 };
/** Stage directions in square brackets: the ones the voices can act, and [whisper]. */
export const SOUNDS_OF_MOUTH = ['laugh', 'chuckle', 'cough', 'sigh', 'gasp', 'groan', 'sniff', 'clear throat', 'shush'] as const;
const WHISPER = /\[\s*(?:whisper|whispers|whispering|whispered)\s*\]\s*/gi;

export interface Asked { voice: VoiceId; how: Manner; text: string; radio?: string }
/** What a line is filed under. The same function runs in the game and in the tool that renders the voices. */
export function plan(text: string, voice: VoiceId, mood: Mood = 'calm', loud = false): Asked & { spl: number } {
  const air = WHISPER.test(text), t = text.replace(WHISPER, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
  WHISPER.lastIndex = 0;
  const how: Manner = air ? 'air' : mood === 'scared' ? 'scared' : loud || mood === 'angry' ? 'loud' : mood === 'sad' || mood === 'tired' || mood === 'hurt' ? 'sad' : 'calm';
  const spl = loud ? 88 : air ? SPEECH.air : mood === 'angry' ? 75 : mood === 'happy' ? 66 : mood === 'hurt' ? 63 : SPEECH[how];
  return { voice, how, text: t, spl };
}
/** Short name of a line: voice, manner and a hash of the words. */
export function keyOf(a: Asked): string { let h = 0x811c9dc5, g = 5381; for (const c of a.text.toLowerCase()) { const k = c.codePointAt(0)!; h = Math.imul(h ^ k, 16777619) >>> 0; g = (Math.imul(g, 33) + k) >>> 0; } return `${a.voice}.${a.how}.${h.toString(36)}${(g % 46656).toString(36).padStart(3, '0')}`; }
/** Length of a line nobody recorded, by its syllables and stops. */
export function secondsOf(text: string): number { const t = text.replace(/\[[^\]]*\]/g, ' '), s = (t.toLowerCase().match(/[aeiouy]+|\d/g) ?? []).length, stops = (t.match(/[,;:]/g) ?? []).length, ends = (t.match(/[.!?]+/g) ?? []).length; return Math.max(0.45, s * 0.185 + stops * 0.16 + Math.max(0, ends - 1) * 0.32 + 0.18); }
