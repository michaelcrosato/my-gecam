import { type Ink, type Paint, romText, type Size, WHITE } from './lettering.ts';
import { DISPLAY } from './rom.ts';

export interface GaugeSpec { id: string; read: () => string | number | null | undefined; label?: string; bar?: boolean; warn?: (v: number) => boolean }
export const MOST = 3;
const SIZE: Size = { rom: DISPLAY, dx: 1.6, dy: 2 }, CELLS = 5;
export const GAUGE_PITCH = 42;
/** Readings every camera of the time had a little picture for. */
const PICTURE: Record<string, 'battery' | 'tape'> = { battery: 'battery', light: 'battery', torch: 'battery', lamp: 'battery', tape: 'tape' };

/** What a gauge says right now, as text that only changes when the display would. `share` is 0..1 when it is a bar. With nothing to say ('' or null) it is `mute`: not even its label is shown. */
export function reading(g: GaugeSpec, v: string | number | null | undefined, cells = CELLS): { text: string; share: number | null; hot: boolean; mute: boolean } {
  if (v === null || v === undefined || v === '') return { text: '', share: null, hot: false, mute: true };
  const n = typeof v === 'number' ? v : parseFloat(v), bar = typeof v === 'number' && (g.bar ?? PICTURE[g.id] === 'battery');
  const share = bar ? Math.max(0, Math.ceil(Math.min(1, Math.max(0, n)) * cells - 1e-6)) / cells : null;
  const text = share !== null ? '' : typeof v === 'string' ? v : PICTURE[g.id] === 'tape' && g.label === undefined ? `${Math.ceil(n)}MIN` : Number.isInteger(n) || Math.abs(n) >= 100 ? String(Math.round(n)) : n.toFixed(1);
  return { text, share, hot: !!g.warn && Number.isFinite(n) && g.warn(n), mute: false };
}

function battery(c: Ink, x: number, y: number, share: number): number {
  const w = 46, h = 20, fill = WHITE as string;
  c.fillStyle = '#050505'; c.fillRect(x - 2, y - 2, w + 4, h + 4); c.fillRect(x + w, y + 3, 7, h - 6);
  c.fillStyle = fill; c.fillRect(x, y, w, h); c.fillRect(x + w, y + 6, 4, h - 12);
  c.fillStyle = '#050505'; c.fillRect(x + 3, y + 4, w - 6, h - 8);
  c.fillStyle = fill;
  for (let i = 0; i < Math.round(share * CELLS); i++) c.fillRect(x + 5 + i * 7.4, y + 6, 5.6, h - 12);
  return w + 8;
}
function cassette(c: Ink, x: number, y: number): number {
  const w = 40, h = 24, fill = WHITE as string;
  c.fillStyle = '#050505'; c.fillRect(x - 2, y - 2, w + 4, h + 4);
  c.fillStyle = fill; c.fillRect(x, y, w, h);
  c.fillStyle = '#050505'; c.fillRect(x + 3, y + 4, w - 6, h - 8);
  c.fillStyle = fill;
  for (const k of [12, 28]) { c.beginPath(); c.arc(x + k, y + h / 2, 5.4, 0, 7); c.fill(); }
  c.fillRect(x + 12, y + h / 2 + 2, 16, 3);
  return w + 8;
}

/** One reading per row, in the camera's own display. Returns its width. */
export function paintGauge(c: Ink, g: GaugeSpec, r: { text: string; share: number | null }, x: number, y: number, right: boolean, fill: Paint): number {
  const cell = SIZE.rom.w * SIZE.dx, kind = PICTURE[g.id], label = g.label ?? (kind ? '' : g.id), segments = r.share === null ? '' : '▮'.repeat(Math.round(r.share * CELLS)) + '▯'.repeat(CELLS - Math.round(r.share * CELLS));
  const words = `${label}${label && (r.text || (segments && kind !== 'battery')) ? ' ' : ''}${kind === 'battery' ? '' : segments}${r.text}`, pic = kind === 'battery' ? 54 : kind === 'tape' ? 48 : 0, gap = pic && words ? 6 : 0, wide = pic + gap + [...words].length * cell;
  let at = right ? x - wide : x;
  if (kind === 'battery') at += battery(c, at, y + 8, r.share ?? 1) + gap;
  if (kind === 'tape') at += cassette(c, at, y + 6) + gap;
  if (words) romText(c, SIZE, words, at, y, { fill });
  return wide;
}
