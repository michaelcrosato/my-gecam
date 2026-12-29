// Counts flashes in a row of pictures as tests for photosensitive viewers do (WCAG 2.3.1, after the tool that checks television): a flash is a pair of opposing changes of relative
// luminance by a tenth of white or more, the darker side below 0.8. More than three within a second are too many as soon as they cover a quarter of any ten degrees of view, which on a
// picture of 1024 x 768 is a window of 341 x 256. A red flash is the same with R - G - B, by 20 of 320, where one of the two states is a saturated red (R at least 0.8 of all).

/** One picture cut into blocks: for each its relative luminance, how red it is, and whether that is a saturated red. */
export interface Blocks { w: number; h: number; light: Float32Array; red: Float32Array; full: Uint8Array }
const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
export function blocksOf(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Blocks {
  const light = new Float32Array(w * h), red = new Float32Array(w * h), full = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const r = linear[rgba[i * 4]], g = linear[rgba[i * 4 + 1]], b = linear[rgba[i * 4 + 2]]; light[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b; red[i] = Math.max(0, r - g - b); full[i] = +(r / Math.max(1e-6, r + g + b) >= 0.8); }
  return { w, h, light, red, full };
}

/** When each flash of one block was complete, in pictures: a rise and a fall, or a fall and a rise, of `least` or more. With `full` a change counts only from or to a picture in which that is set. */
function flashesOf(v: readonly number[], least: number, darkest: number, full?: readonly number[]): number[] {
  const turns: { at: number; up: boolean }[] = [], one = (a: number, b: number): boolean => !full || !!(full[a] || full[b]); let lo = 0, hi = 0, way = 0; // places of the lowest and the highest since the last turn
  for (let i = 1; i < v.length; i++) {
    const x = v[i]; if (x < v[lo]) lo = i; if (x > v[hi]) hi = i;
    if (way <= 0 && x - v[lo] >= least && v[lo] < darkest && one(lo, i)) { turns.push({ at: i, up: true }); way = 1; hi = lo = i; } else if (way >= 0 && v[hi] - x >= least && x < darkest && one(hi, i)) { turns.push({ at: i, up: false }); way = -1; lo = hi = i; }
    if (way > 0) lo = hi; else if (way < 0) hi = lo; // from here on only the way back counts
  }
  return turns.filter((_, i) => i % 2 === 1).map((t) => t.at);
}

/** The most flashes in any second that a quarter of ten degrees sees together, bright ones and red ones. Up to three are allowed. */
export function flashes(pictures: readonly Blocks[], fps: number): { bright: number; red: number; /** The largest change of a tenth of the picture from one picture to the next, 0..1. */ jump: number } {
  const { w, h } = pictures[0], wide = Math.round(w / 3), tall = Math.round(h / 3), share = (wide * tall) / 4;
  const most = (of: (p: Blocks) => Float32Array, least: number, darkest: number, full?: (p: Blocks) => Uint8Array): number => {
    const all = Array.from({ length: w * h }, (_, i) => flashesOf(pictures.map((p) => of(p)[i]), least, darkest, full && pictures.map((p) => full(p)[i]))), sum = new Int32Array((w + 1) * (h + 1)), at = (x: number, y: number): number => sum[y * (w + 1) + x]; let worst = 0;
    /** Is there a window, wherever it lies, of which more than its share has flashed more often than `worst` in the second that ends with picture t? `sum` holds how many such blocks there are above and to the left. */
    const more = (t: number): boolean => {
      for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { let n = 0; for (const end of all[y * w + x]) if (end > t - fps && end <= t) n++; row += +(n > worst); sum[(y + 1) * (w + 1) + x + 1] = at(x + 1, y) + row; }
      for (let y = 0; y + tall <= h; y++) for (let x = 0; x + wide <= w; x++) if (at(x + wide, y + tall) - at(x + wide, y) - at(x, y + tall) + at(x, y) > Math.floor(share)) return true;
      return false;
    };
    for (const t of new Set(all.flat())) while (more(t)) worst++; // a second is at its worst when a flash has just been completed
    return worst;
  };
  let jump = 0; for (let t = 1; t < pictures.length; t++) { const d = Array.from(pictures[t].light, (x, i) => Math.abs(x - pictures[t - 1].light[i])).sort((a, b) => b - a); jump = Math.max(jump, d[Math.floor(d.length / 10)]); }
  return { bright: most((p) => p.light, 0.1, 0.8), red: most((p) => p.red, 0.0625, 2, (p) => p.full), jump };
}
