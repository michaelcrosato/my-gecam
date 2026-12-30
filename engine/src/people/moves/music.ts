import { set } from './kinds.ts';

/** At a real piano: how high its keys were and how far before his hips, and how many seconds there are from one note to the next. */
const keys = (note: number): object => ({ keyboard: [0.73, 0.262, note] });
/** A piano, and the stool so far before it that the keys lie under the hands. */
const piano = (name: string): string => `const piano = g.props.add('piano_console', { at: [0.3, -2.2] }), seat = g.props.add('piano_stool', { at: [0.3, -1.63], facing: 0 }); yield joe.sit(seat); yield joe.act('${name}', { seconds: 16 })`;

/** Playing an instrument. A pianist and guitarists were recorded while they really played; the piano is played on its own keys, which go down (people/plays.ts). */
export const MUSIC = set('music', {
  play_piano: { m: 'music_piano_begin', sat: true, stays: true, then: ['music_piano'], leaves: ['music_piano_end'], heeds: true, ...keys(0.3), needs: 'piano', about: 'lifts his hands from the lap to the keys and plays the piano, quietly, looks at his right hand; at the end the last chords', also: 'pianist music bar concert keyboard ballad jazz slow sad lesson recital', code: piano('play_piano'), before: 'sit', after: 'sit_back bow' },
  play_piano_lively: { m: 'music_piano_begin', sat: true, stays: true, then: ['music_piano_lively'], leaves: ['music_piano_end'], heeds: true, ...keys(0.2), needs: 'piano', about: 'plays the piano upright and in a good mood, looks up from the keys now and then', also: 'pianist ragtime saloon bar cheerful happy swing boogie party entertainer', code: piano('play_piano_lively'), before: 'sit', after: 'bow' },
  pound_piano: { m: 'music_piano_begin', sat: true, stays: true, then: ['music_piano_hard'], leaves: ['music_piano_end'], heeds: true, ...keys(0.18), needs: 'piano', about: 'bends over the keys of the piano and hammers on them', also: 'pianist angry loud furious rock passion bang thunder drunk play', code: piano('pound_piano'), before: 'sit', after: 'stand_up_heavy' },
  play_piano_fast: { m: 'music_piano_begin', sat: true, stays: true, then: ['music_piano_fast'], leaves: ['music_piano_end'], heeds: true, ...keys(0.11), needs: 'piano', about: 'plays the piano like a virtuoso: leaps, runs, chords from one end to the other', also: 'pianist concert classical recital difficult show genius grand', code: piano('play_piano_fast'), before: 'sit', after: 'bow' },
});
