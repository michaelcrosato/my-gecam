import { fail } from '../core/errors.ts';
import type { Random } from '../core/random.ts';

/** What cars were painted at the time, as [colour, how common]. The 1980s were beige in America and white in Japan. */
const PALETTES: Record<string, [string, number][]> = {
  us: [['#b3a283', 10], ['#5a4231', 8], ['#5b1a20', 9], ['#20304d', 9], ['#8ea3b2', 9], ['#d6d3c7', 12], ['#9c9fa0', 9], ['#17181b', 6], ['#26392d', 6], ['#94804f', 5], ['#86201d', 7], ['#6c6f72', 8], ['#d3c9a7', 6], ['#3f6172', 3]],
  jp: [['#e4e3dd', 40], ['#acafb0', 14], ['#1a1b1e', 8], ['#1d2945', 8], ['#4b4f53', 8], ['#4c1a22', 5], ['#b9ac90', 7], ['#8fa3ae', 5], ['#7c1c1c', 5]],
  jp_sport: [['#e2e1dc', 16], ['#17181b', 16], ['#3e4246', 16], ['#971419', 14], ['#a7abad', 12], ['#17254a', 12], ['#6a1c2c', 4], ['#c39a18', 3], ['#1c4a3a', 4]],
  eu: [['#8d1b1a', 14], ['#dcdad2', 14], ['#1f2f4e', 12], ['#a2a5a6', 12], ['#2e4634', 9], ['#bdae8a', 9], ['#17181b', 8], ['#5a4231', 5], ['#5f6366', 9], ['#c7a02c', 3], ['#3d6d8c', 5]],
  van: [['#d8d5ca', 40], ['#5a4231', 10], ['#1f2d47', 10], ['#a89873', 10], ['#1a1a1c', 8], ['#6d2420', 8], ['#7d8c93', 10]],
  work: [['#dad9d3', 62], ['#7f9aa8', 10], ['#1f3a63', 8], ['#c08a20', 7], ['#2d5340', 7], ['#8a1f1c', 6]],
  race: [['#a11216', 10], ['#12357e', 10], ['#d9a312', 10], ['#dedcd6', 10], ['#c4560f', 8], ['#0f5a3a', 6], ['#17181b', 6], ['#1d8296', 5]],
};
export function colorFor(kind: string, r: Random): string {
  const list = PALETTES[kind] ?? PALETTES.us, all = list.reduce((s, [, n]) => s + n, 0); let t = r.next() * all;
  for (const [c, n] of list) if ((t -= n) <= 0) return c;
  return list[0][0];
}
const NAMED: Record<string, string> = { white: '#e2e1dc', black: '#17181b', red: '#971419', blue: '#17254a', silver: '#a7abad', grey: '#5f6366', gray: '#5f6366', green: '#26392d', yellow: '#c39a18', beige: '#b3a283', brown: '#5a4231', gold: '#94804f', orange: '#b4500f', maroon: '#5b1a20' };
/** '#rrggbb' out of whatever a game wrote for a colour. */
export function hexOf(css: string, where = 'vehicles.add'): string {
  const t = String(css).trim().toLowerCase(), m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(t); if (m) return m[1].length === 3 ? '#' + [...m[1]].map((x) => x + x).join('') : t;
  return NAMED[t] ?? fail(where, `color is "${css}"`, `write it as '#1b1d22', or one of: ${Object.keys(NAMED).join(', ')}.`);
}
/** Linear colour, and whether it is one of the greys, silvers and deep blues that had metal flakes in the lacquer. */
export function paintOf(css: string, where = 'vehicles.add'): { rgb: [number, number, number]; flake: number } {
  const h = hexOf(css, where).slice(1), c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), max = Math.max(...c), min = Math.min(...c), sat = max ? (max - min) / max : 0;
  const lin = c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return { rgb: lin, flake: (sat < 0.13 && max > 0.24 && max < 0.72) || (sat > 0.35 && sat < 0.75 && max > 0.2 && max < 0.62 && c[2] >= c[0]) ? 0.4 : 0 };
}
