import type { Genre } from '../contract.ts';
import type { Session } from '../core/session.ts';
import { type Input, inputSettings, type MenuItem } from '../input/index.ts';
import { mic } from './extras.ts';

export interface Page { id: string; name: string; items: MenuItem[] }
/** What the pages may do to the running game. */
export interface Reach { session: Session; input: Input<any>; genre: Genre; /** The game named enemies, so auto-fire has a meaning. */ autoFire: boolean; changeButtons(): void; /** Something changed by itself: draw the page again. */ repaint(): void }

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
  const sound: MenuItem[] = [{ kind: 'slider', id: 'volume', label: 'Volume', value: p.volume, min: 0, max: 1, step: 0.1, format: share, onChange: (v) => s.settings.set('volume', v) }];
  const all = inputSettings(input), extras: MenuItem[] = all.filter((i) => i.id === 'dualsense');
  let controls: MenuItem[];
  if (touch) {
    const t = input.settings, set = (k: string) => (v: unknown): void => input.set({ [k]: v } as never);
    controls = [
      { kind: 'slider', id: 'touchSensitivity', label: 'Look speed', value: t.touchSensitivity, min: 0.3, max: 3, step: 0.1, format: share, onChange: set('touchSensitivity') },
      ...(r.genre === 'shooter' ? [{ kind: 'slider', id: 'touchAim', label: 'Aim help', value: t.touchAim, min: 0, max: 1, step: 0.1, format: share, onChange: set('touchAim') } as MenuItem] : []),
      ...(r.genre === 'shooter' && r.autoFire ? [{ kind: 'toggle', id: 'touchAutoFire', label: 'Fire by itself', value: t.touchAutoFire, hint: 'Shoots while an enemy is in the sights.', onChange: set('touchAutoFire') } as MenuItem] : []),
      ...(r.genre === 'drive' ? [{ kind: 'toggle', id: 'touchAutoThrottle', label: 'Accelerate by itself', value: t.touchAutoThrottle, onChange: set('touchAutoThrottle') } as MenuItem] : []),
      ...all.filter((i) => i.id === 'invertY' || i.id === 'rumble'),
    ];
    if (!input.actionNames().some((n) => input.need(n, null, 'settings').type === 'look')) controls.shift();
  } else controls = [...all.filter((i) => i.id !== 'dualsense'), { id: 'buttons', label: 'Change buttons', onSelect: r.changeButtons }];
  if (extras.length) input.dualsense.onChange = r.repaint;
  if (mic.wanted && mic.supported) {
    const item: MenuItem = { kind: 'toggle', id: 'microphone', label: 'Microphone', value: mic.on, hint: 'The game hears how loud you are. Nothing is recorded or sent.', onChange: (v) => { if (!v) { mic.disable(); return; } void mic.enable().then((ok) => { if (!ok) { (item as any).value = false; item.hint = mic.problem; } r.repaint(); }); } };
    extras.push(item);
  }
  return [{ id: 'picture', name: 'Picture', items: picture }, { id: 'sound', name: 'Sound', items: sound }, { id: 'controls', name: 'Controls', items: controls }, ...(extras.length ? [{ id: 'extras', name: 'Extras', items: extras }] : [])];
}

/** The hand that holds the camera changes at once, also in a run that is on. */
export function applyShake(s: Session, v: number): void {
  const g = s.run as any, cam = g?.made?.get?.('cam');
  if (!g) return;
  g.shake = v;
  for (const rig of [cam, ...(cam?.insets ?? [])]) if (rig?.holder) rig.holder.shake = v;
}
