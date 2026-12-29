import { CanvasTexture, SRGBColorSpace } from 'three/webgpu';
import type { Random } from '../core/random.ts';

const L = 'ABCDEFGHJKLMNPRSTUVWXYZ', KANA = 'あいうえかきくけこさすせそたちつてとなにぬねのはひふほまみむめもやゆらりるろ', TOWNS = ['品川', '練馬', '足立', '横浜', '多摩', '川崎', '大宮', '千葉'];
/** A number plate's text, as the country wrote them around 1990. */
export function plateFor(country: 'us' | 'jp' | 'eu' | null, r: Random, id = ''): string {
  if (!country) return ''; const n = (d: number) => String(r.int(0, 10 ** d - 1)).padStart(d, '0'), l = (c: number) => Array.from({ length: c }, () => r.pick([...L])).join('');
  if (country === 'us') return /police|fire|ambulance/.test(id) ? `${r.int(1, 9)}${n(5)}` : r.chance(0.6) ? `${l(3)} ${n(3)}` : `${n(3)} ${l(3)}`;
  if (country === 'jp') return `${r.pick(TOWNS)} ${/taxi|truck|bus/.test(id) ? r.pick(['55', '11', '44']) : r.pick(['33', '52', '55', '56', '57', '59', '77', '78'])} ${r.pick([...KANA])} ${r.int(10, 99)}-${n(2)}`;
  return r.chance(0.5) ? `${r.pick([...'ABCDEFGH'])}${r.int(1, 999)} ${l(3)}` : `${l(r.int(1, 2))}·${l(2)} ${r.int(100, 9999)}`;
}

const W = 1024, H = 1024, COLS = 4, ROWS = 8, CW = W / COLS, CH = H / ROWS;
/** All plates in view on one picture: every vehicle gets a cell. */
export class Plates {
  readonly texture: CanvasTexture | null = null;
  private c: OffscreenCanvasRenderingContext2D | null = null;
  private cells: (string | null)[] = Array(COLS * ROWS).fill(null);
  private next = 0;
  /** The plates that hang on a car one can read them on: their places are not given to others. */
  worn: () => Iterable<readonly [string, string | null]> = () => [];
  constructor() {
    if (typeof OffscreenCanvas === 'undefined') return; const cv = new OffscreenCanvas(W, H); this.c = cv.getContext('2d')!; this.c.fillStyle = '#c8c8c0'; this.c.fillRect(0, 0, W, H);
    const t = new CanvasTexture(cv as any); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; this.texture = t;
  }
  /** Corner of a cell in the picture (u0, v0, u1, v1) for this text, drawn on first use. */
  cell(text: string, country: string | null): [number, number, number, number] {
    const N = this.cells.length, key = `${country}|${text}`; let i = this.cells.indexOf(key); if (i < 0) {
      const held = this.cells.includes(null) ? null : new Set([...this.worn()].map(([t, c]) => `${c}|${t}`)); for (let k = 0; k < N && held?.has(this.cells[this.next]!); k++) this.next = (this.next + 1) % N;
      i = this.next; this.next = (this.next + 1) % N; this.cells[i] = key; this.draw(i, text, country);
    }
    const x = (i % COLS) / COLS, y = Math.floor(i / COLS) / ROWS, e = 1.5 / W; return [x + e, y + e, x + 1 / COLS - e, y + 1 / ROWS - e];
  }
  private draw(i: number, text: string, country: string | null): void {
    const c = this.c; if (!c) return; const x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH; c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, CW, CH); c.clip(); c.textAlign = 'center'; c.textBaseline = 'middle';
    const fit = (t: string, px: number, mx: number, my: number, w: number, font = '"Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif') => { c.font = `bold ${px}px ${font}`; c.save(); c.translate(mx, my); const m = c.measureText(t).width; c.scale(Math.min(1, w / m), 1); c.fillText(t, 0, 0); c.restore(); };
    if (country === 'jp') {
      const [town, no, kana, num] = text.split(' '), work = no === '11' || no === '44' || kana === 'taxi'; c.fillStyle = work && no === '55' ? '#1c5c36' : '#e9e8e0'; c.fillRect(0, 0, CW, CH); c.fillStyle = work && no === '55' ? '#e9e8e0' : '#1c4a31'; const jp = '"gothic-jp", "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", sans-serif';
      fit(`${town ?? ''} ${no ?? ''}`, 34, 128, 25, 130, jp); fit(kana ?? '', 30, 24, 84, 28, jp); fit((num ?? text).replace('-', '‐'), 78, 146, 84, 200); c.beginPath(); c.arc(38, 24, 5, 0, 7); c.arc(218, 24, 5, 0, 7); c.fill();
    } else if (country === 'eu') { c.fillStyle = '#e4e2d6'; c.fillRect(0, 0, CW, CH); c.fillStyle = '#141414'; c.lineWidth = 4; c.strokeStyle = '#141414'; c.strokeRect(5, 5, CW - 10, CH - 10); fit(text, 92, 128, 68, 226); }
    else { c.fillStyle = '#e6e3d6'; c.fillRect(0, 0, CW, CH); const g = c.createLinearGradient(0, 0, 0, 34); g.addColorStop(0, '#7d95ad'); g.addColorStop(1, '#e6e3d6'); c.fillStyle = g; c.fillRect(0, 0, CW, 34); c.fillStyle = '#23365f'; fit(text, 74, 128, 70, 232); fit('19 · STATE · 88', 17, 128, 15, 160); c.fillStyle = '#a33'; c.fillRect(14, 104, 26, 14); c.fillStyle = '#c98a1a'; c.fillRect(216, 104, 26, 14); }
    c.fillStyle = 'rgba(60,45,30,0.16)'; for (let k = 0; k < 26; k++) c.fillRect((k * 97) % CW, (k * 53) % CH, 3 + (k % 5), 2 + (k % 4)); c.restore(); this.texture!.needsUpdate = true;
  }
}
