// Dead zones and response curves. Pure functions.

/** Scaled radial dead zone: no jump at the inner edge, full tilt before the mechanical edge, direction kept. */
export function radial(x: number, y: number, inner: number, outer: number): { x: number; y: number; tilt: number } {
  const m = Math.hypot(x, y);
  if (m <= inner) return { x: 0, y: 0, tilt: 0 };
  const tilt = Math.min(1, (m - inner) / (outer - inner));
  return { x: (x / m) * tilt, y: (y / m) * tilt, tilt };
}

/** The same for one axis (steering, triggers). */
export function axial(v: number, inner: number, outer: number): number {
  const m = Math.abs(v);
  return m <= inner ? 0 : Math.sign(v) * Math.min(1, (m - inner) / (outer - inner));
}

/** Power curve on the tilt only, so diagonal pushes keep their direction. 1 is linear, 2 is gentle near the centre. */
export function curved(v: { x: number; y: number; tilt: number }, exponent: number): { x: number; y: number; tilt: number } {
  if (v.tilt === 0 || exponent === 1) return v;
  const t = v.tilt ** exponent;
  return { x: (v.x / v.tilt) * t, y: (v.y / v.tilt) * t, tilt: t };
}

/** Moves a value towards a target at a fixed rate; used to turn on/off keys into a steering wheel or a pedal. */
export function approach(from: number, to: number, step: number): number {
  return from < to ? Math.min(to, from + step) : Math.max(to, from - step);
}
