import type { Session } from '../core/session.ts';
import { dualSenseSettings, type Input, inputSettings, type MenuItem } from '../input/index.ts';
import type { Assist } from '../input/menu.ts';
import { mic } from './mic.ts';

export interface Page { id: string; name: string; items: MenuItem[] }
/** What the pages may do to the running game. */
export interface Reach { session: Session; input: Input<any>; /** Help for thumbs that means something in this game. */ assists: readonly Assist[]; /** He flies an aircraft, and it helps him now. */ flying?: boolean; changeButtons(): void; /** Something changed by itself: draw the page again. */ repaint(): void }

const share = (v: number): string => `${Math.round(v * 100)}%`;

/** Settings in short pages. Pages without anything to set on this device are left out. */
export function pagesOf(r: Reach): Page[] {
  const { session: s, input } = r, p = s.settings.value, touch = input.device === 'touch';
  const picture: MenuItem[] = [
    { kind: 'slider', id: 'shake', label: 'Camera shake', value: p.shake, min: 0, max: 1, step: 0.1, format: share, hint: 'How much the hand or the car moves the picture.', onChange: (v) => { s.settings.set('shake', v); applyShake(s, v); } },
    { kind: 'slider', id: 'brightness', label: 'Brightness', value: p.brightness, min: 0.6, max: 1.6, step: 0.1, format: share, hint: 'Raise it until you can just see into the dark corners.', onChange: (v) => s.settings.set('brightness', v) },
    { kind: 'toggle', id: 'captions', label: 'Captions', value: p.subtitles, hint: 'Speech in writing, as a television shows it.', onChange: (v) => s.settings.set('subtitles', v) },
  ];
  if (!touch && document.fullscreenEnabled) picture.push({ kind: 'toggle', id: 'fullscreen', label: 'Full screen', value: !!document.fullscreenElement, onChange: (v) => void (v ? input.fullscreen() : document.exitFullscreen().catch(() => undefined)) });
  const sound: MenuItem[] = ([['volume', 'Volume'], ['music', 'Music'], ['effects', 'Effects'], ['voices', 'Voices']] as const).map(([id, label]) => ({ kind: 'slider', id, label, value: p[id], min: 0, max: 1, step: 0.1, format: share, onChange: (v) => s.settings.set(id, v) }));
  const controls = inputSettings(input, { ...(touch ? { assists: r.assists } : {}), flying: r.flying }), extras: MenuItem[] = touch ? [] : dualSenseSettings(input);
  if (!touch) controls.push({ id: 'buttons', label: 'Change buttons', onSelect: r.changeButtons });
  if (extras.length) input.dualsense.onChange = r.repaint;
  if (mic.wanted) sound.push({ kind: 'toggle', id: 'microphone', label: 'Microphone', value: mic.chosen, hint: mic.muted ? 'Muted on the controller.' : 'The game hears how loud you are. Nothing is recorded or sent.', locked: mic.problem || undefined, onChange: (v) => { mic.chosen = v; s.settings.set('microphone', v); } });
  return [{ id: 'picture', name: 'Picture', items: picture }, { id: 'sound', name: 'Sound', items: sound }, { id: 'controls', name: 'Controls', items: controls }, ...(extras.length ? [{ id: 'extras', name: 'Extras', items: extras }] : [])];
}

/** The hand that holds the camera changes at once, also in a run that is on. */
export function applyShake(s: Session, v: number): void {
  const g = s.run as any, cam = g?.made?.get?.('cam');
  if (!g) return;
  g.shake = v;
  for (const rig of [cam, ...(cam?.insets ?? [])]) if (rig?.holder) rig.holder.shake = v;
}
