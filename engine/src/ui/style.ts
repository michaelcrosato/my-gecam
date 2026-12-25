import type { Game, GameSpec } from '../contract.ts';
import { choose } from '../core/errors.ts';
import { setsOf } from '../input/sets.ts';
import type { CaptionStyle } from './captions.ts';

/** How a programme presents itself: title, results, name captions. */
export type Style = NonNullable<GameSpec<any>['style']>;
export const STYLES: Record<Style, { about: string; caption: CaptionStyle }> = {
  tape: { about: 'a home cassette with a handwritten label', caption: 'home' },
  evidence: { about: 'a police evidence label with typed fields', caption: 'cops' },
  race: { about: 'the opening of a Japanese street-racing video', caption: 'race' },
  film: { about: 'the title card of a documentary film', caption: 'documentary' },
  station: { about: 'the opening of a local television programme', caption: 'news' },
  network: { about: 'American network sports of the 1980s', caption: 'network' },
};

/** The style that suits a game that did not choose one: the camera says most, the genre the rest. */
export function styleFor(spec: Pick<GameSpec<any>, 'camera' | 'controls'>): Style {
  const id = typeof spec.camera === 'object' ? spec.camera.id : spec.camera ?? 'vhs', [genre] = setsOf(spec.controls); // of two sets the first one says what kind of game it is
  if ((typeof spec.camera === 'object' && spec.camera.film) || /^film/.test(id)) return 'film';
  if (id === 'dashcam' || id === 'cctv') return 'evidence';
  if (id === 'betacam') return genre === 'drive' ? 'network' : 'station';
  if (genre === 'drive' || id === 'onboard') return 'race';
  if (genre === 'shooter') return 'evidence';
  return 'tape';
}
/** The game's own choice or the one that suits it, with the channel on the station's sign and the network's letters. */
export function lookOf(g: Game | { spec: GameSpec<any> }): { style: Style; caption: CaptionStyle; station: string; letters: string } {
  const spec = (g as { spec: GameSpec<any> }).spec, style = spec.style ?? styleFor(spec);
  return { style, caption: choose('game', 'style', style, STYLES).caption, station: spec.station ?? '6', letters: spec.station ?? '' };
}
