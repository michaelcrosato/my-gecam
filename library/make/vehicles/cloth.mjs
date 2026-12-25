// Which part of a person's picture is jacket, shirt or sweater, so that arms.mjs and crew.mjs can dye it and games can ask for another colour.
// All people of the library share one layout: sleeves on both sides, hands below them, chest and back in the middle, trousers above the sleeves.

/** Name in g.vehicles.add({ sleeves }), where the sleeve and where the front end in the picture (0 top, 1 bottom), and the colour it is dyed with here; calm takes the pattern out, all dyes what is light as well. */
export const WEAR = {
  Male_Adult_10: { name: 'sports', sleeve: 0.8435, hem: 0.985, dye: '#262b36' }, Business_Male_03: { name: 'suit', sleeve: 0.829, hem: 0.85 }, Male_Adult_12: { name: 'denim', sleeve: 0.829, hem: 0.87 },
  Male_Adult_20: { name: 'hoodie', sleeve: 0.7, hem: 0.94 }, Police_Male_03: { name: 'police', sleeve: 0.845, hem: 0.785 }, Military_Male_06: { name: 'soldier', sleeve: 0.862, hem: 0.9, dye: '#4d4b36', calm: 0.3, all: true }, // his printed pattern is younger than our cameras: plain olive
};
const lin = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }, back = (x) => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)), step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, light = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** The picture of a body as { rgb, mask, width, height, mean }: dyed where it should be, 255 in the mask where it is cloth, and how bright that cloth is on average, linear. White shirts, cuffs and stripes stay what they are. `cap`: the picture is the head's, and only what he wears on it is dyed. */
export async function dressed(sharp, image, who, cap = false) {
  const w = WEAR[who], { data, info: { width: W, height: H } } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true }), rgb = Buffer.from(data), mask = Buffer.alloc(W * H); let sum = 0, all = 0; if (!w) return { rgb, mask, width: W, height: H, mean: 0 };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H, i = y * W + x, r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2], side = u < 0.31 || u > 0.69, here = cap ? (w.all && v > 0.46 && !(u < 0.14 && v > 0.58) && !(u < 0.36 && v > 0.8) && r < b * 1.22 && g > 12 ? 1 : 0) : side ? (w.all && v < 0.43 ? 1 : 0) + step(0.425, 0.435, v) * (1 - step(w.sleeve - 0.002, w.sleeve + 0.002, v)) : v < 0.83 || Math.abs(u - 0.5) < 0.115 ? 1 - step(w.hem - 0.002, w.hem + 0.002, v) : 0; if (!here) continue;
    const low = Math.min(r, g, b), l = light(r, g, b), white = w.all ? 0 : step(105, 150, low) * (1 - step(28, 60, Math.max(r, g, b) - low)), skin = v > (w.all ? 0.84 : 0.8) && !cap && l > 0.08 && r > g * 1.12 && g > b * 1.12 ? 1 : 0, m = Math.min(1, here) * (1 - white) * (1 - skin); mask[i] = Math.round(m * 255); if (l > 0.0015) { sum += l * m; all += m; } // the black between the islands does not count
  }
  const mean = all ? sum / all : 0; if (w.dye && mean) { const c = [1, 3, 5].map((k) => lin(parseInt(w.dye.slice(k, k + 2), 16))), l0 = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; for (let i = 0; i < W * H; i++) { const m = mask[i] / 255; if (!m) continue; const k = (light(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) / mean) ** (w.calm ?? 1); for (let q = 0; q < 3; q++) rgb[i * 3 + q] = Math.round(rgb[i * 3 + q] * (1 - m) + back(c[q] * k) * m); } return { rgb, mask, width: W, height: H, mean: l0 }; }
  return { rgb, mask, width: W, height: H, mean };
}
