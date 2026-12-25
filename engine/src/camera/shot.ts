/** How somebody looks in the picture right now. */
export interface Shot {
  /** 0 useless .. 1 what an editor hopes for: all of the below together. */
  score: number;
  /** In the picture and not hidden by anything solid. */
  seen: boolean;
  /** close: head and shoulders; medium: to the waist; wide: the whole figure; far: small. Null when not seen. */
  kind: 'close' | 'medium' | 'wide' | 'far' | null;
  /** Where the head is, 0..1 from the top left. */
  x: number; y: number;
  /** Height of the figure as a share of the picture's: 1 fills it from top to bottom, 4 is a face. */
  size: number;
  /** 1 looks into the lens, 0 from the side, -1 shows the back. */
  face: number;
  /** 1 rests in the picture, 0 smears past. */
  steady: number;
  /** 1 well lit, 0 in the dark. */
  light: number;
}
const between = (v: number, a: number, b: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Puts a figure on it, as an editor would: right size, head in the upper half and not at the edge, face to the lens, still, and light on it. */
export function rate(s: Omit<Shot, 'score' | 'kind' | 'light'> & { lux: number }): Shot {
  const light = between(Math.log10(Math.max(0.05, s.lux)), -1, 0.9), kind = !s.seen ? null : s.size > 2.6 ? 'close' : s.size > 1.25 ? 'medium' : s.size > 0.45 ? 'wide' : 'far';
  const size = between(s.size, 0.12, 0.9) * (1 - 0.6 * between(s.size, 5, 10)), place = (1 - between(Math.abs(s.x - 0.5), 0.24, 0.47)) * (1 - 0.7 * between(s.y, 0.45, 0.85)) * between(s.y, 0, 0.09), face = 0.55 + 0.45 * between(s.face, -0.5, 0.6);
  return { seen: s.seen, x: s.x, y: s.y, size: s.size, face: s.face, steady: s.steady, light, kind, score: s.seen ? size * (0.25 + 0.75 * place) * face * (0.35 + 0.65 * s.steady) * (0.15 + 0.85 * light) : 0 };
}
