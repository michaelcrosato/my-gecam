// Counts flashes in a row of pictures as tests for photosensitive viewers do (WCAG 2.3.1, after the tool that checks television): a flash is a pair of opposing changes of relative
// luminance by a tenth of white or more, the darker side below 0.8. More than three within a second are too many as soon as they cover a quarter of any ten degrees of view, which on a
// picture of 1024 x 768 is a window of 341 x 256. A red flash is the same between a saturated red and something else.

/** One picture cut into blocks: for each its relative luminance and how red it is. */
export interface Blocks { w: number; h: number; light: Float32Array; red: Float32Array }
const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
export function blocksOf(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Blocks {
  const light = new Float32Array(w * h), red = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { const r = linear[rgba[i * 4]], g = linear[rgba[i * 4 + 1]], b = linear[rgba[i * 4 + 2]]; light[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b; red[i] = r / Math.max(1e-6, r + g + b) >= 0.8 ? Math.max(0, r - g - b) : 0; }
  return { w, h, light, red };
}

/** When each flash of one block was complete, in pictures: a rise and a fall, or a fall and a rise, of `least` or more. */
function flashesOf(v: readonly number[], least: number, darkest: number): number[] {
  const turns: { at: number; up: boolean }[] = []; let lo = v[0], hi = v[0], way = 0;
  for (let i = 1; i < v.length; i++) {
    const x = v[i]; lo = Math.min(lo, x); hi = Math.max(hi, x);
    if (way <= 0 && x - lo >= least && lo < darkest) { turns.push({ at: i, up: true }); way = 1; hi = x; lo = x; } else if (way >= 0 && hi - x >= least && x < darkest) { turns.push({ at: i, up: false }); way = -1; lo = x; hi = x; }
    if (way > 0) lo = hi; else if (way < 0) hi = lo; // from here on only the way back counts
  }
  return turns.filter((_, i) => i % 2 === 1).map((t) => t.at);
}

/** The most flashes in any second that a quarter of ten degrees sees together, bright ones and red ones. Up to three are allowed. */
export function flashes(pictures: readonly Blocks[], fps: number): { bright: number; red: number; /** The largest change of a tenth of the picture from one picture to the next, 0..1. */ jump: number } {
  const { w, h } = pictures[0], wide = Math.round(w / 3), tall = Math.round(h / 3), share = (wide * tall) / 4;
  const most = (of: (p: Blocks) => Float32Array, least: number, darkest: number): number => {
    const all = Array.from({ length: w * h }, (_, i) => flashesOf(pictures.map((p) => of(p)[i]), least, darkest)); let worst = 0;
    for (let t = 0; t < pictures.length; t += Math.ceil(fps / 10)) {
      const now = all.map((f) => f.reduce((n, at) => n + +(at > t - fps && at <= t), 0));
      for (let y = 0; y + tall <= h; y += 2) for (let x = 0; x + wide <= w; x += 2) { const seen: number[] = []; for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) seen.push(now[(y + j) * w + x + i]); seen.sort((a, b) => b - a); worst = Math.max(worst, seen[Math.floor(share)]); }
    }
    return worst;
  };
  let jump = 0; for (let t = 1; t < pictures.length; t++) { const d = Array.from(pictures[t].light, (x, i) => Math.abs(x - pictures[t - 1].light[i])).sort((a, b) => b - a); jump = Math.max(jump, d[Math.floor(d.length / 10)]); }
  return { bright: most((p) => p.light, 0.1, 0.8), red: most((p) => p.red, 0.0625, 2), jump };
}
