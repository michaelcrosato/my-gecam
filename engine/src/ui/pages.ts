import { lensesOf, looksOf } from '../core/seats.ts';
import type { Session } from '../core/session.ts';
import type { Prefs } from '../core/settings.ts';
import { type Kind, tongue } from '../core/tongue.ts';
import { type ButtonItem, type ChoiceItem, dualSenseSettings, type Input, inputSettings, type MenuItem, sure } from '../input/index.ts';
import type { Settings as InputSettings } from '../input/index.ts';
import type { Assist } from '../input/menu.ts';
import { mic } from './mic.ts';

export interface Page { id: string; name: string; items: MenuItem[]; /** Whose words its rows are, if not the engine's. */ kind?: Kind }
/** What the pages may do to the running game. */
export interface Reach {
  session: Session; input: Input<any>;
  /** Help for thumbs that means something in this game. */ assists: readonly Assist[];
  /** He flies an aircraft, and it helps him now. */ flying?: boolean;
  /** What he does for a while in this game, and may hold or press: crouching, aiming, running. */ holds: readonly string[];
  /** Two share the keyboard, a side for each. */ halves?: boolean;
  /** Another list, with every button. */ changeButtons(): void;
  /** Full screen, or back out of it. */ fullscreen(on: boolean): void;
  /** Something changed by itself: draw the page again, or, with `anew`, make it again. */ repaint(anew?: boolean): void;
}

const share = (v: number): string => tongue.percent(v);
/** More rows do not fit on a page that is read from the sofa. */
const MOST = 8;
/** The last row of a page. No game can call one of its own like this: their names begin with a letter. */
const NORMAL = '.normal';
/** Which of the controls' rows go to a page of their own when all of them do not fit on one. */
const BUTTONS = ['glyphs', 'crouch', 'steady', 'aim', 'run', 'sprint', 'touchSide', 'touchSize', 'touchAutoFire', 'touchAutoThrottle', 'touchAutoGears'];
const SOUND = ['volume', 'music', 'effects', 'voices', 'microphone'] as const, PICTURE = ['shake', 'flashes', 'brightness', 'captions', 'picture', 'detail', 'motion'] as const;

/** Settings in short pages, for the device in hand. The last row of each puts everything on it back to normal. */
export function pagesOf(r: Reach): Page[] {
  const { session: s, input } = r, p = s.settings.value, touch = input.device === 'touch', word = (value: string, label: string) => ({ value, label });
  const put = <K extends keyof Prefs>(k: K) => (v: unknown): void => { s.settings.set(k, v as Prefs[K]); };
  const picture: MenuItem[] = [
    { kind: 'slider', id: 'shake', label: 'Camera shake', value: p.shake, min: 0, max: 1, step: 0.1, format: share, hint: 'How much the picture sways and shakes.', onChange: (v) => { s.settings.set('shake', v); applyShake(s, v); } },
    { kind: 'choice', id: 'flashes', label: 'Flashes', value: p.flashes, options: [word('full', 'Full'), word('soft', 'Soft')], hint: 'Soft: shots, lightning and beacons come and go gently, for eyes that cannot bear flashes.', onChange: put('flashes') },
    { kind: 'slider', id: 'brightness', label: 'Brightness', value: p.brightness, min: 0.6, max: 1.6, step: 0.1, format: share, hint: 'Raise it until you can just see into the dark corners.', onChange: put('brightness') },
    { kind: 'choice', id: 'captions', label: 'Captions', value: p.captions, options: [word('off', 'Off'), word('on', 'On'), word('large', 'Large')], hint: 'Speech in writing, as a television shows it.', onChange: put('captions') },
    { kind: 'choice', id: 'picture', label: 'Picture', value: p.picture, options: [word('whole', 'Whole screen'), word('old', '4:3, as it was')], onChange: put('picture') },
    ...(s.engine.software ? [] : [{ kind: 'choice', id: 'detail', label: 'Detail', value: p.detail, options: [word('auto', 'Automatic'), word('full', 'Full'), word('light', 'Light')], hint: s.engine.weak ? 'Full is meant for computers. It counts from the next time you open the game.' : 'Light runs smoothly on weaker machines.', onChange: put('detail') } as MenuItem]),
    ...(s.engine.hand ? [{ kind: 'choice', id: 'motion', label: 'Motion', value: p.motion, options: [word('steady', 'Steady'), word('smooth', 'Smooth')], hint: 'Smooth: twice as many pictures a second, for as long as your phone stays cool.', onChange: put('motion') } as MenuItem] : []),
    ...(document.fullscreenEnabled ? [{ kind: 'toggle', id: 'fullscreen', label: 'Full screen', value: !!document.fullscreenElement, onChange: r.fullscreen } as MenuItem] : []),
  ];
  const sound: MenuItem[] = ([['volume', 'Volume'], ['music', 'Music'], ['effects', 'Effects'], ['voices', 'Voices']] as const).map(([id, label]) => ({ kind: 'slider', id, label, value: p[id], min: 0, max: 1, step: 0.1, format: share, onChange: put(id) }));
  if (mic.wanted) sound.push({ kind: 'toggle', id: 'microphone', label: 'Microphone', value: mic.chosen, hint: mic.muted ? 'Muted on the controller.' : 'The game hears how loud you are. Nothing is recorded or sent.', locked: mic.problem || undefined, onChange: (v) => { mic.chosen = v; s.settings.set('microphone', v); } });

  // Where nobody plays, the hands have nothing to set but whether they feel it, and what the buttons of the menus look like.
  const plays = input.actionNames().some((n) => n !== 'pause'), controls = inputSettings(input, { ...(touch ? { assists: r.assists } : {}), flying: r.flying, holds: touch ? r.holds.filter((n) => input.touch.steady !== n) : r.holds }).filter((i) => plays || i.id === 'rumble' || i.id === 'glyphs');
  if (!touch && plays) controls.push({ id: 'buttons', label: 'Change buttons', onSelect: r.changeButtons, ...(r.halves && input.device === 'kbm' ? { locked: 'Two share this keyboard. Each side has its own keys.' } : {}) });
  // The extras of a DualSense where one is in hand; or where the page itself would open it, for which it needs a click.
  const ds = input.dualsense, extras: MenuItem[] = !touch && (ds.asks || ds.on || (input.device === 'pad' && input.pad?.brand === 'playstation')) ? dualSenseSettings(input, { triggers: [...(s.assets.source.made?.extras ?? []), ...input.extras, ...(s.run?.input?.extras ?? [])].includes('adaptive triggers') }) : []; // as the test run has found it, and as it has shown since
  ds.onChange = () => r.repaint(true);

  const back = (items: MenuItem[], names: readonly (keyof Prefs)[], own: readonly string[] = []): MenuItem[] => {
    const mine = own.filter((n) => !r.holds.includes(n)) as (keyof InputSettings)[], held = own.filter((n) => r.holds.includes(n)), usual = (): boolean => names.every((k) => s.settings.value[k] === s.settings.start[k]) && input.usual(mine, held);
    const row: ButtonItem = sure(input, NORMAL, 'Back to normal', () => { s.settings.reset(names); input.reset(mine, held); if (names.includes('shake')) applyShake(s, s.settings.value.shake); if (names.includes('microphone')) mic.chosen = s.settings.value.microphone; r.repaint(true); });
    row.disabled = usual(); for (const i of items as { kind?: string; onChange?: (v: never) => void }[]) if (i.kind) { const change = i.onChange; i.onChange = (v) => { change?.(v); row.disabled = usual(); }; }
    return items.some((i) => i.kind && !i.locked) ? [...items, row] : items;
  }, ids = (items: readonly MenuItem[]): string[] => items.filter((i) => i.kind).map((i) => i.id);
  const page = (id: string, name: string, items: MenuItem[]): Page => ({ id, name, items: back(items, [], ids(items)) }), first = controls.filter((i) => !BUTTONS.includes(i.id) && i.id !== 'buttons'), rest = controls.filter((i) => !first.includes(i));
  return [
    ...(s.choices.shown.length ? [ownPage(r)] : []), // in a round everybody plays the usual game: that page shows only what helps somebody to follow
    { id: 'picture', name: 'Picture', items: back(picture, PICTURE) }, { id: 'sound', name: 'Sound', items: back(sound, mic.wanted ? SOUND : SOUND.slice(0, 4)) },
    ...(!controls.length ? [] : controls.length < MOST ? [page('controls', 'Controls', controls)] : [page('controls', 'Controls', first), page('buttons', 'Buttons', rest)]), ...(extras.length ? [page('extras', 'DualSense', extras)] : []),
  ];
}

/** "This game": what the game itself lets a player choose. A run that is on goes by what was chosen before it, and a row that differs says so. */
function ownPage(r: Reach): Page {
  const { choices } = r.session, normal = sure(r.input, NORMAL, 'Back to normal', () => { choices.back(); r.repaint(true); });
  const items = choices.shown.map((c): ChoiceItem => {
    const item: ChoiceItem = { kind: 'choice', id: c.id, label: c.label, value: c.value, options: c.options, ...(c.hint ? { hint: c.hint } : {}) }, tell = (): void => { const now = choices.shown; item.note = now.find((x) => x.id === c.id)!.later ? 'from the next run' : undefined; normal.disabled = now.every((x) => x.value === x.usual); };
    item.onChange = (v) => { choices.set(c.id, v); tell(); }; tell(); return item;
  });
  return { id: 'game', name: 'This game', kind: 'choice', items: [...items, normal] };
}

/** The hand that holds the camera changes at once, also in a run that is on: of several each has one, and so has whoever films them. */
export function applyShake(s: Session, v: number): void {
  const g = s.run as any; if (!g) return; g.shake = v;
  for (const cam of new Set([...lensesOf(g), ...looksOf(g).map((l) => l.cam)]) as Set<any>) for (const rig of [cam, ...(cam?.insets ?? [])]) if (rig?.holder) rig.holder.shake = v;
}
