import { show, tongue } from '../core/tongue.ts';
import { type Board, type BoardRow, type Flag, type Room, speedOf } from './board.ts';
import { type GaugeSpec, type Reading, twoSides } from './gauges.ts';
import { fit, type Ink, shadowText, W, write } from './lettering.ts';

// American network sports around 1985: condensed capitals in yellow and white with a hard black shadow, and boxes in the network's blue.
const YELLOW = '#f6d31f', WHITE = '#f1efe6', BLACK = '#070709', RED = '#c8201e', face = 'network';

export const FLAGS: Record<Exclude<Flag, 'checkered'>, { cloth: string; ink: string }> = {
  green: { cloth: '#1d9440', ink: WHITE }, yellow: { cloth: YELLOW, ink: BLACK }, white: { cloth: '#f4f3ee', ink: BLACK }, red: { cloth: RED, ink: WHITE }, chequered: { cloth: '#f4f3ee', ink: WHITE },
};
export const cloth = (f: Flag | undefined): keyof typeof FLAGS | undefined => (f === 'checkered' ? 'chequered' : f);

/** A flag in the wind, `w` wide; the chequered one has its squares. */
export function paintFlag(c: Ink, f: keyof typeof FLAGS, x: number, y: number, w: number): void {
  const h = w * 0.68, wave = (k: number): number => Math.sin(k * 6.6 + 0.5) * h * 0.11, edge = (): void => { c.beginPath(); for (let i = 0; i <= 12; i++) c.lineTo(x + (w * i) / 12, y + wave(i / 12)); for (let i = 12; i >= 0; i--) c.lineTo(x + (w * i) / 12, y + h + wave(i / 12)); c.closePath(); };
  c.save(); c.lineJoin = 'round'; edge(); c.strokeStyle = BLACK; c.lineWidth = 5; c.stroke(); c.fillStyle = FLAGS[f].cloth; c.fill(); c.clip();
  if (f === 'chequered') { c.fillStyle = BLACK; for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) c.fillRect(x + (w * i) / 5, y - h * 0.12 + (h * 1.24 * j) / 4 + wave((i + 0.5) / 5) * 0.8, w / 5, (h * 1.24) / 4); }
  const fold = c.createLinearGradient(x, 0, x + w, 0); for (const [k, a] of [[0, 0.05], [0.3, 0.3], [0.52, 0], [0.78, 0.34], [1, 0.1]]) fold.addColorStop(k, `rgba(0,0,0,${a})`);
  c.fillStyle = fold; c.fillRect(x, y - h, w, h * 3); c.restore();
}

/** A box as a graphics computer filled it: a rule on top, one below, and a hard shadow. */
export function paintBox(c: Ink, x: number, y: number, w: number, h: number, fill: string | null, rules = true): void {
  c.fillStyle = '#050507'; c.fillRect(x + 6, y + 7, w, h);
  if (fill) c.fillStyle = fill; else { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#2d52bd'); g.addColorStop(1, '#0f1d5a'); c.fillStyle = g; }
  c.fillRect(x, y, w, h);
  if (rules) { c.fillStyle = YELLOW; c.fillRect(x, y, w, 5); c.fillStyle = RED; c.fillRect(x, y + h - 5, w, 5); }
}

export const ordinal = (n: number): string => n + (n % 100 > 10 && n % 100 < 14 ? 'TH' : ['TH', 'ST', 'ND', 'RD'][n % 10] ?? 'TH');
/** 1ST and 2ND in English; what other languages write there is in their list. */
const nth = (n: number): string => tongue.say('engine.race.place', { place: n }) ?? ordinal(n);
/** What stands under the lap, in English: how many are left, or what the flag means. The lap being driven still counts as one to go. */
export function lapLine(b: Board): { text: string; flag?: keyof typeof FLAGS } | null {
  const f = cloth(b.flag), left = Array.isArray(b.lap) ? Math.min(b.lap[1], b.lap[1] - b.lap[0] + 1) : null;
  if (f === 'chequered') return { text: 'FINISH', flag: f }; if (f === 'red') return { text: 'RED FLAG', flag: f }; if (f === 'yellow') return { text: 'CAUTION', flag: f };
  if (f === 'white' || left === 1) return { text: 'LAST LAP', flag: 'white' };
  return left !== null && left > 1 ? { text: `${left} TO GO` } : f === 'green' ? { text: 'GREEN FLAG', flag: f } : null;
}

export interface Placed { left: number; right: number; /** How far the two columns reach towards the middle. */ from: number; to: number }
/** Laps, flag, place and time on the left, the running order on the right, the speed at the foot. */
export function paintNetwork(c: Ink, b: Board, rows: readonly BoardRow[], { from: edge, to: far, left, right, foot, end, dark }: Room): Placed {
  const SIDE = edge + 2, END = far - 2; let y = left, z = right, from = SIDE, to = END;
  const wide = (x: number): void => { from = Math.max(from, SIDE + x); };
  if (b.replay) { if (!dark) write(c, show('race', 'REPLAY'), SIDE, y + 35, { size: 46, face, color: YELLOW }); return { left: y + 46, right: z, from: SIDE + 126, to }; }
  if (b.lap !== undefined) { wide(write(c, typeof b.lap === 'string' ? tongue.upper(b.lap) : show('race', `LAP ${b.lap[0]}`), SIDE, y + 30, { size: 42, face, color: YELLOW })); y += 38; }
  const told = lapLine(b), line = told && { ...told, text: show('race', told.text) };
  if (line?.flag) {
    const f = FLAGS[line.flag], w = fit(c, line.text, face, 28, 200, { track: 0.02, word: 0.1 }).width + 64;
    c.fillStyle = '#050507'; c.fillRect(SIDE + 4, y + 5, w, 32); c.fillStyle = '#17171c'; c.fillRect(SIDE, y, 46, 32); c.fillStyle = line.flag === 'chequered' ? '#17171c' : f.cloth; c.fillRect(SIDE + 46, y, w - 46, 32);
    paintFlag(c, line.flag, SIDE + 7, y + 5, 32); write(c, line.text, SIDE + 55, y + 26, { size: 28, face, color: f.ink, edge: 'none' }); wide(w + 6); y += 42;
  } else if (line) { wide(write(c, line.text, SIDE, y + 21, { size: 29, face, color: WHITE })); y += 31; }
  if (b.position !== undefined) {
    const own = typeof b.position === 'string', w = write(c, own ? tongue.upper(String(b.position)) : nth(+b.position[0]), SIDE, y + 36, { size: 48, face, color: WHITE });
    wide(w + (own ? 0 : write(c, show('race', `OF ${b.position[1]}`), SIDE + w + 8, y + 36, { size: 25, face, color: YELLOW }) + 8)); y += 46;
  }
  if (b.time !== undefined) { const w = write(c, show('race', 'TIME'), SIDE, y + 21, { size: 25, face, color: YELLOW }); wide(w + 8 + write(c, b.time, SIDE + w + 8, y + 21, { size: 29, face, color: WHITE })); y += 31; }
  if (rows.length) {
    const numbers = rows.some((r) => r.number !== undefined), gaps = rows.some((r) => r.gap), h = 27, w = 40 + (numbers ? 36 : 0) + 112 + (gaps ? 62 : 0), x = END - w, jump = (i: number): number => (i > 0 && typeof rows[i].place === 'number' && typeof rows[i - 1].place === 'number' && +rows[i].place - +rows[i - 1].place > 1 ? 1 : 0), high = rows.length * h + 9 + rows.reduce((n, _, i) => n + jump(i) * 6, 0);
    c.fillStyle = 'rgba(12,25,82,.74)'; c.fillRect(x, z, w, high); c.fillStyle = YELLOW; c.fillRect(x, z, w, 4);
    let at = z + 6;
    rows.forEach((r, i) => {
      if (jump(i)) { c.fillStyle = 'rgba(241,239,230,.55)'; c.fillRect(x + 8, at + 2, w - 16, 2); at += 6; }
      if (r.you) { c.fillStyle = YELLOW; c.fillRect(x, at, w, h); }
      // Long names get narrower letters, never lower ones: every line of the list is equally high.
      const put = (t: string, px: number, color: string, right: boolean, room: number): void => { const f = fit(c, t, face, 26, room, { min: 26, track: 0.02, word: 0.1 }); c.textAlign = 'left'; shadowText(c, t, right ? px - f.width : px, at + 21.5, r.you ? BLACK : color, r.you ? 0 : 3, f.squeeze); };
      put(String(r.place), x + 33, WHITE, true, 28); if (r.number !== undefined) put(String(r.number), x + 67, YELLOW, true, 30);
      put(tongue.upper(r.name), x + (numbers ? 77 : 43), WHITE, false, 104); if (r.gap) put(r.gap, END - 8, YELLOW, true, 58);
      at += h;
    });
    z += high + 10; to = Math.min(to, x);
  }
  if (b.speed !== undefined && foot !== null) {
    const [n, unit] = speedOf(b, 'network'), u = write(c, unit, end, foot, { size: 27, face, color: YELLOW, align: 'right' });
    write(c, n, end - u - 7, foot, { size: 54, face, color: WHITE, align: 'right' });
  }
  return { left: y, right: z, from, to };
}

/** The network's letters, and what they stand in front of: 'CTN' becomes CTN SPORTS, two words stay as they are. */
export function letters(station: string): [string, string] { const [first, ...rest] = station.trim().toUpperCase().split(/\s+/); return first ? [first, rest.join(' ') || 'SPORTS'] : ['LIVE', '']; }
/** The network's sign in the corner, there all the time. `y` is the line it stands on, `end` its right end. */
export function paintBug(c: Ink, station: string, y: number, end: number): void {
  const [sign, more] = letters(station), a = station ? sign : show('engine', sign), b = more === 'SPORTS' ? show('engine', more) : more;
  c.save(); c.globalAlpha = 0.88;
  const w = b ? write(c, b, end, y, { size: 27, face, color: YELLOW, align: 'right', width: 150 }) + 7 : 0;
  write(c, a, end - w, y, { size: 27, face, color: WHITE, align: 'right', width: 150 });
  c.restore();
}

/** A name over the lower third, `w` wide from `x`. '#43 Dale Rainey' puts the car's number in a box of its own. Says how far it reaches and how narrow its letters got. */
export function paintLowerThird(c: Ink, title: string, sub: string, station: string, x: number, w: number): { x0: number; x1: number; squeeze: number } {
  const m = /^#\s?(\S{1,3})\s+(.+)$/.exec(title), y = 338, h = sub ? 86 : 60, a = m ? 98 : 0, [net] = letters(station), room = w - a - 32, sign = station ? net : '', name = tongue.upper(m ? m[2] : title), low = tongue.upper(sub);
  paintBox(c, x, y, w, h, null);
  const back = tongue.dir === 'rtl'; if (m) { const at = back ? x + w - a + 8 : x; c.fillStyle = YELLOW; c.fillRect(at, y, a - 8, h); write(c, m[1], at + (a - 8) / 2, y + h / 2 + 21, { size: 60, face, color: BLACK, align: 'center', width: a - 20, edge: 'none' }); }
  const from = back ? x + w - a - 16 : x + a + 16, align = back ? 'right' : 'left'; write(c, name, from, y + (sub ? 44 : 43), { size: 44, face, color: YELLOW, width: room, align });
  let free = room; if (sub) { const n = sign ? write(c, sign, back ? x + 14 : x + w - 14, y + 74, { size: 24, face, color: YELLOW, align: back ? 'left' : 'right' }) : 0; free = room - n - 14; write(c, low, from, y + 74, { size: 28, face, color: WHITE, width: free, align }); }
  const narrow = (t: string, size: number, wide: number): number => (t ? fit(c, t, face, size, wide, { min: size * 0.7, track: 0.02, word: 0.1 }).squeeze : 1);
  return { x0: x, x1: x + w + 6, squeeze: Math.min(narrow(name, 44, room), narrow(low, 28, free)) };
}

/** One reading in the network's hand: TIRES and a bar, FUEL 9, GAP with two sides. Returns its width; without ink it only measures, with the pen `m`. */
export function paintReading(m: Ink, c: Ink | null, g: GaugeSpec, r: Reading, x: number, y: number, dark: boolean): number {
  const label = tongue.upper(g.label ?? show('gauge_label', g.id)), text = tongue.upper(r.text), size = (t: string, s: number, room: number): number => (t ? fit(m, t, face, s, room, { min: s * 0.7, track: 0.02, word: 0.1 }).width : 0);
  m.save(); const at = label ? Math.max(62, size(label, 25, 90) + 10) : 2, all = at + (r.share === null ? size(text, 28, W) + 4 : r.mid !== null ? 134 : 90), wide = all + (r.jump ? size(r.jump.text, 28, 130) + 12 : 0); m.restore();
  if (!c) return wide;
  if (label) write(c, label, x, y + 20, { size: 25, face, color: r.hot && dark ? RED : YELLOW, width: 90 });
  if (r.jump) write(c, r.jump.text, x + all + 8, y + 20, { size: 28, face, color: r.jump.good ? '#7ee08a' : '#ff7a66', width: 130 });
  if (r.share === null) write(c, text, x + at, y + 20, { size: 28, face, color: r.hot ? '#ff7a66' : WHITE });
  else if (r.mid !== null) twoSides(c, r, x + at, y + 11.5, 128, 9, ['#d8342c', '#2aa04c', WHITE]);
  else { c.fillStyle = '#050507'; c.fillRect(x + at - 3, y + 2, 92, 19); c.fillStyle = '#41413c'; c.fillRect(x + at, y + 5, 86, 13); c.fillStyle = r.hot ? RED : WHITE; c.fillRect(x + at, y + 5, Math.max(r.share > 0 ? 3 : 0, 86 * r.share), 13); }
  return wide;
}
/** From one reading to the next. */
export const READING_PITCH = 27;
