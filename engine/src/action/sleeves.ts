import { type MeshStandardMaterial, Texture } from 'three/webgpu';
import { choose } from '../core/errors.ts';

type RGB = readonly [number, number, number];
/** A cloth: its colour, and what is printed on it. */
interface Cloth { base: RGB; print?: 'rocks' | 'leaves' }
/** Sleeves by name. `arm` is the stored arm they are photographed on; the others are cloth painted over the shirt. */
export const SLEEVES: Record<string, { arm: 'arm_plain' | 'arm_bare' | 'arm_gloved'; cloth: Cloth | null }> = {
  shirt: { arm: 'arm_plain', cloth: null }, bare: { arm: 'arm_bare', cloth: null }, jacket: { arm: 'arm_gloved', cloth: null },
  desert: { arm: 'arm_plain', cloth: { base: [201, 178, 142], print: 'rocks' } }, woodland: { arm: 'arm_plain', cloth: { base: [92, 98, 66], print: 'leaves' } },
  olive: { arm: 'arm_plain', cloth: { base: [88, 87, 64] } }, black: { arm: 'arm_plain', cloth: { base: [40, 38, 37] } }, denim: { arm: 'arm_plain', cloth: { base: [76, 86, 101] } },
};
const LEATHER: RGB = [52, 44, 38];

/** Finds the arm and the cloth for a name or a colour. */
export function sleevesOf(name: string, where: string): { arm: string; cloth: Cloth | null } {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(name)?.[1];
  if (hex) { const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex; return { arm: 'arm_plain', cloth: { base: [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as unknown as RGB } }; }
  return choose(where, 'kind of sleeves', name, SLEEVES, "Or give a colour: sleeves: '#6b5a44'.");
}

// ------------------------------------------------------------------------------------------------ printed cloth
const spot = (x: number, y: number, k: number): number => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth noise, -1 to 1. */
function clouds(x: number, y: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return ((spot(i, j, k) * (1 - a) + spot(i + 1, j, k) * a) * (1 - b) + (spot(i, j + 1, k) * (1 - a) + spot(i + 1, j + 1, k) * a) * b) * 2 - 1;
}
const wavy = (x: number, y: number, k: number): number => clouds(x, y, k) * 0.66 + clouds(x * 2.3, y * 2.3, k + 7) * 0.34;
/** Colour of a print at a point of the sleeve, metres round the arm and along it. Drawn after the cloth armies wore in 1980 to 1995. */
function print(c: Cloth, x: number, y: number): RGB {
  if (c.print === 'rocks') { // broad bands of sand and brown with little stones, lit from above, scattered over them
    const X = Math.floor(x / 0.05), Y = Math.floor(y / 0.05);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const a = X + i, b = Y + j; if (spot(a, b, 3) > 0.62) continue;
      const dx = x - (a + 0.2 + 0.6 * spot(a, b, 4)) * 0.05, dy = y - (b + 0.2 + 0.6 * spot(a, b, 5)) * 0.05, r = 0.0045 + 0.0035 * spot(a, b, 6), way = Math.atan2(dy, dx), edge = r * (1 + 0.35 * Math.sin(way * 3 + a) + 0.2 * Math.sin(way * 5 + b));
      if (Math.hypot(dx, dy) < edge) return [48, 40, 34];
      if (Math.hypot(dx + 0.0022, dy + 0.0026) < edge) return [224, 212, 188];
    }
    const n = wavy(x * 7 + 3, y * 17, 1), m = wavy(x * 6, y * 13 + 9, 2);
    return n > 0.3 ? [122, 90, 63] : n > 0.12 ? [157, 124, 88] : m > 0.24 ? [178, 163, 126] : c.base;
  }
  if (c.print === 'leaves') {
    const n = wavy(x * 13, y * 20 + 4, 11), m = wavy(x * 15 + 8, y * 22, 12), k = wavy(x * 20 + 2, y * 30, 13);
    return k > 0.36 ? [44, 43, 40] : n > 0.16 ? [104, 82, 58] : m > 0.26 ? [151, 142, 106] : c.base;
  }
  return c.base;
}

/**
 * Paints cloth over the sleeve and leather over the skin of a photographed arm, RGBA bytes in place. Folds, seams and buttons stay:
 * only the colour changes. Skin is told from cloth by its warmth; above `cuff` (a share of the height) it is left alone.
 */
export function paint(px: Uint8ClampedArray, w: number, h: number, cloth: Cloth | null, gloves: boolean, cuff = 0): void {
  const warm = (i: number): number => { const s = (px[i] - px[i + 2]) / Math.max(40, px[i]); return Math.min(1, Math.max(0, (s - 0.09) / 0.09)); }, light = (i: number): number => px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
  let sum = 0, n = 0, bare = 0, m = 0;
  for (let i = 0; i < px.length; i += 4) { const l = light(i); if (l < 14) continue; if (warm(i) > 0.5) { bare += l; m++; } else { sum += l; n++; } }
  const mean = sum / (n || 1), skin = bare / (m || 1), put = (i: number, c: RGB, k: number, share: number) => { for (let q = 0; q < 3; q++) px[i + q] += (c[q] * k - px[i + q]) * share; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, l = light(i), s = warm(i);
    if (cloth && s < 1 && l > 5) put(i, print(cloth, (x / w) * 0.36, (y / h) * 0.62), Math.min(1.45, Math.max(0.3, (l / mean) ** 0.85)), 1 - s);
    if (gloves && s > 0 && y > cuff * h + 5 * Math.sin(x * 0.07)) put(i, LEATHER, Math.min(1.8, Math.max(0.35, (l / skin) ** 1.6)), s);
  }
}

/** The last few arms that have been painted. It takes up to an eighth of a second, and whoever begins again wears what he wore: so they stay, on the card as well, like the library's own. */
const painted = new Map<string, MeshStandardMaterial>();
/** The same arm in other cloth. Where pictures cannot be drawn (tests), the arm stays as it is. */
export function dressed(material: MeshStandardMaterial, cloth: Cloth | null, gloves: boolean, cuff = 0): MeshStandardMaterial {
  const map = material.map, im = map?.image as ImageBitmap | undefined;
  if ((!cloth && !gloves) || !map || !im || typeof OffscreenCanvas === 'undefined') return material;
  const key = JSON.stringify([material.uuid, cloth, gloves, cuff]), had = painted.get(key); if (had) { painted.delete(key); painted.set(key, had); return had; }
  const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height); paint(d.data, im.width, im.height, cloth, gloves, cuff); g.putImageData(d, 0, 0);
  const t = new Texture(c.transferToImageBitmap()); t.flipY = map.flipY; t.colorSpace = map.colorSpace; t.wrapS = map.wrapS; t.wrapT = map.wrapT; t.anisotropy = map.anisotropy; t.channel = map.channel; t.needsUpdate = true; t.userData.keep = true;
  const m = material.clone(); m.map = t; m.userData = { ...material.userData, keep: true }; painted.set(key, m);
  if (painted.size > 8) { const [oldest, x] = painted.entries().next().value!; painted.delete(oldest); x.map!.dispose(); x.dispose(); } return m;
}
