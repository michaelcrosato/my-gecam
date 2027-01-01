/**
 * What is seen in a window of any shape, in numbers. The machines of the time were made for 4:3 and everything about them was measured there, so that shape stays what it was,
 * sample for sample. A wider window shows more to both sides of the same picture, and past cinema width a little less above and below. An upright one shows the middle of it, a
 * little closer where the lens is wide, and much more above and below.
 */
export interface Shape {
  /** Width by height, kept between 0.3 and 4. */
  readonly aspect: number;
  /** Samples in a line and lines in a picture, as the tape holds them. A line is as fine at every shape; an upright picture has more lines, for it is looked at from closer. */
  readonly samples: number;
  readonly lines: number;
  /** Nothing of the 4:3 picture is cut off, whatever the window: `g.cam.whole`. */
  readonly whole?: boolean;
}
/** Half the width and half the height of what is seen one metre away. */
export interface Slopes { x: number; y: number }

const OLD = 4 / 3, DEGREE = Math.PI / 180, soft = (x: number, a: number, b: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The narrowest and the widest shape there is. */
const NARROW = 0.3, WIDE = 4;
/** The shape all machines had: 720 x 480. */
export const TV: Shape = { aspect: OLD, samples: 720, lines: 480 };

export function shapeOf(aspect: number): Shape {
  if (!(Math.abs(aspect / OLD - 1) > 1e-3)) return TV; // a window that is a pixel off, or none at all
  const a = Math.min(WIDE, Math.max(NARROW, aspect)), lines = 4 * Math.round(120 * Math.sqrt(Math.max(1, OLD / a)));
  return { aspect: a, lines, samples: Math.min(1920, 8 * Math.round((1.125 * a * lines) / 8)) };
}

/** How much of the old picture's middle is left, 1 all of it: the largest 4:3 part of any window shows that share of what a television would show, across and down. `fov` in radians, across a 4:3 picture. */
export const shareOf = (aspect: number, fov: number): number => (aspect >= OLD ? Math.sqrt(Math.min(1, 1.9 / aspect)) : (0.75 * aspect) ** (0.35 * soft(fov, 27 * DEGREE, 60 * DEGREE)));
/** What a lens that takes in `fov` radians across a 4:3 picture shows in this shape. */
export function slopes(shape: number | Pick<Shape, 'aspect' | 'whole'>, fov: number): Slopes {
  const plain = typeof shape === 'number', aspect = plain ? shape : shape.aspect, x = Math.tan(fov / 2), k = !plain && shape.whole ? 1 : shareOf(aspect, fov), y = x * 0.75 * k;
  return aspect >= OLD ? { x: y * aspect, y } : { x: x * k, y: (x * k) / aspect };
}

/** Half of what may be in anybody's picture: as wide as the widest window shows it, two monitors side by side, and as high as the narrowest. What is outside of that nobody sees, whatever window he has. */
export const widest = (fov: number, whole = false): Slopes => ({ x: slopes({ aspect: WIDE, whole }, fov).x, y: slopes({ aspect: NARROW, whole }, fov).y });

/** How much a lens bends a straight line at the corner of what it sees: `barrel` at its widest (`fov` in degrees), less when it is zoomed in to `now`, in radians. */
export const bendOf = ({ barrel, fov }: { barrel: number; fov: number }, now: number): number => barrel * Math.min(1, Math.tan(now / 2) / Math.tan((fov * DEGREE) / 2));
/** Where a bent picture shows what a straight one would show at `u`, `v`, both -1..1 from edge to edge: so many times as far from the middle. The recorder goes the other way (EXPOSE in shaders.ts). */
export function straighten(u: number, v: number, aspect: number, bend: number): number {
  const r2 = (u * u * aspect * aspect + v * v) / (aspect * aspect + 1); let k = 1; if (bend) for (let i = 0; i < 6; i++) { const q = r2 * k * k; k = 1 / (1 + bend * q + bend * 0.25 * q * q); } return k;
}

/**
 * How much wider and higher than the lens sees the scene is drawn: room for the shutter's blur at the edges, and for what a bent picture takes from beyond them. `barrel` bends by how
 * far a place is from the middle to the corner, so the ends of a long picture, being near its corners, take more than those of a 4:3 one, for which this was an eighth. In the corners themselves that is enough for
 * all machines but those whose lenses bend the most: the security camera, the one inside a race car, the vest camera of WARRANT. Their corners were smeared from the last dots that had been drawn.
 */
export function marginOf(aspect: number, barrel: number): number {
  const corner = 1.12 + 1.33 * Math.max(0, barrel - 0.1); if (aspect === OLD) return corner;
  const far = Math.max(1, aspect * aspect) / (1 + aspect * aspect); return Math.max(corner, 1.01 + barrel * far * (1 + 0.25 * far));
}

/**
 * How finely the light is worked out for a picture that is so many pixels high on the screen: 1 as finely as ever, from 720 on, 0 as a slow machine does it, up to 500. More than that nobody
 * sees in a small window, in one of four on a page, or in a pane of a split screen, and each of them would cost as much as a whole one. What is recorded stays what it is.
 */
export const detailOf = ({ lines }: Shape, pixels: number): number => Math.min(1, Math.max(0, ((pixels * TV.lines) / lines - 500) / 220));

/**
 * Pixels of the light passes: as many as a 4:3 picture has, `w` x `h`, spread over this shape, for they are what a picture costs. What a larger one lacks is taken off its columns
 * first, by a quarter at most: across, the tape keeps far less than we draw. Measured at 16:9 that saves a fifth of the time, and on tape nobody sees it.
 */
export function pixelsOf({ samples, lines }: Shape, [w, h]: readonly [number, number]): [number, number] {
  const less = Math.min(1, (TV.samples * TV.lines) / (samples * lines)), across = Math.max(0.75, less), both = Math.sqrt(less / across);
  return [8 * Math.round((w * samples * across * both) / TV.samples / 8), 4 * Math.round((h * lines * both) / TV.lines / 4)];
}
