import { fail } from '../../core/errors.ts';
import type { Random } from '../../core/random.ts';
import type { Plan } from './line.ts';

/** Part of a loop, in metres from its start: wide bends and long straights, or city corners. */
export interface Stretch { from: number; to: number; fast: boolean }
interface Corner { angle: number; turn: number; radius: number; ease: number; cut: number }

/** Straights and radii. The least radius is a little more than 700 m, because our carriageway lies eight metres beside the middle of the road. */
const RAD = Math.PI / 180, SHORT = 600, LONG = 1500, TIGHT = 712, WIDE = 1500;
/** From the point where two straights would meet to where the bend begins: circle of `radius`, entered and left over `ease` metres in which it tightens evenly. */
const reach = (turn: number, radius: number, ease: number) => (radius + (ease * ease) / (24 * radius)) * Math.tan(turn / 2) + ease / 2 - ease ** 3 / (240 * radius * radius);

/**
 * A closed loop for 280 km/h: straights of 600 to 1500 m, bends of 700 to 1500 m radius that tighten and open slowly, some of them to the other side.
 * `mixed` puts stretches of city corners between them. It runs clockwise round the origin and begins `start` radians round with a long straight.
 * `out` says how far from the mean circle a corner may lie at an angle, inwards and outwards.
 */
export function flowing(r: Random, metres: number, start: number, mixed: boolean, out: (angle: number) => [number, number]): { plan: Plan; stretches: Stretch[] } {
  // The edges first: long ones, and between them groups of short ones.
  const edges: boolean[] = [], size: number[] = []; let sum = 0;
  if (mixed) {
    const rounds = Math.max(1, Math.round(metres / 7600)), each = metres / rounds;
    for (let k = 0; k < rounds; k++) { const n = Math.max(2, Math.round((each * 0.66) / 1500)); for (let i = 0; i < n; i++) { edges.push(true); size.push(each * (0.66 / n)); } const m = Math.max(4, Math.round((each * 0.34) / 380)); for (let i = 0; i < m; i++) { edges.push(false); size.push(((each * 0.34) / m) * r.range(0.8, 1.2)); } }
  } else for (let i = 0, n = Math.max(4, Math.round(metres / 1780)); i < n; i++) { edges.push(true); size.push(metres / n); }
  for (const l of size) sum += l;
  const n = edges.length, wide = edges.map((e, i) => e && edges[(i - 1 + n) % n]), base: number[] = [], most = Math.max(68, (360 / n) * 1.25) * RAD; { let a = start; for (const l of size) { base.push(a); a += (l / sum) * 2 * Math.PI; } }
  const shift = new Float64Array(n), off = new Float64Array(n), want = wide.map((w) => (w ? r.range(820, WIDE) : r.chance(0.22) ? r.range(95, 140) : r.range(150, 420))), other = wide.map((_, i) => (i % 2 ? 1 : -1));
  // Here the road swings inwards and turns the other way: every fourth wide bend, where there is room.
  let dents = new Set<number>(); const swing = (count: number): void => { dents = new Set(); const all = wide.flatMap((w, i) => (w && out(base[i])[0] < -400 ? [i] : [])); for (let k = 0; k < 60 && dents.size < count && all.length; k++) { const i = r.pick(all); if ([...dents].every((q) => Math.min((q - i + n) % n, (i - q + n) % n) > 2)) dents.add(i); } };
  const draw = (i: number): void => { const a = base[i], [low, high] = out(a), gap = size[i] / (metres / (2 * Math.PI)); shift[i] = r.range(-0.2, 0.2) * gap; off[i] = dents.has(i) ? r.range(low, low * 0.62) : wide[i] ? r.range(Math.max(low, -170), high) : other[i] * r.range(18, 92); };

  // Then the corners: moved about until every straight and every bend is what it should be.
  let R = metres / (2 * Math.PI), corners: Corner[] = [], free: number[] = [], total = 0;
  const bad = new Float64Array(n), px = new Float64Array(n), pz = new Float64Array(n);
  const judge = (): number => {
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < n; i++) { const a = base[i] + shift[i]; px[i] = Math.cos(a) * (R + off[i]); pz[i] = Math.sin(a) * (R + off[i]); }
      const angle = (i: number) => { const j = (i + 1) % n; return Math.atan2(px[j] - px[i], pz[i] - pz[j]); }, long = (i: number) => { const j = (i + 1) % n; return Math.hypot(px[j] - px[i], pz[j] - pz[i]); };
      corners = []; bad.fill(0); total = 0;
      for (let i = 0; i < n; i++) {
        const h = (i - 1 + n) % n, a = angle(h), b = angle(i), turn = Math.atan2(Math.sin(b - a), Math.cos(b - a)), t = Math.abs(turn), room = Math.min(long(h), long(i));
        if (wide[i]) {
          // A wide bend takes what the straights leave it, but never tightens below its least radius.
          const spare = (l: number, first: boolean) => (l - SHORT) * (wide[first ? h : (i + 1) % n] ? 0.5 : 0.8), space = Math.min(spare(long(h), true), spare(long(i), false)); let q = Math.max(want[i], 130 / Math.max(0.05, t)); const ease = (x: number) => Math.min(170, Math.max(90, x * 0.13)); while (q > TIGHT && reach(t, q, ease(q)) > space) q -= 20; q = Math.min(WIDE, Math.max(TIGHT, q));
          corners.push({ angle: b, turn, radius: q, ease: ease(q), cut: reach(t, q, ease(q)) }); bad[i] += (dents.has(i) ? Math.max(0, turn + 11 * RAD) : Math.max(0, 11 * RAD - t)) * 12 + Math.max(0, t - most) * 6 + Math.max(0, ease(q) + 40 - q * t) / 60;
        } else { const e = 30, q = Math.min(want[i], Math.max(20, 0.44 * room - e / 2) / Math.max(0.02, Math.tan(t / 2))); corners.push({ angle: b, turn, radius: Math.max(60, q), ease: Math.min(e, q * t * 0.8), cut: reach(t, Math.max(60, q), Math.min(e, q * t * 0.8)) }); bad[i] += Math.max(0, 88 - q) / 20 + Math.max(0, t - 100 * RAD) * 5 + (edges[h] || edges[i] ? Math.max(0, 9 * RAD - t) * 10 : 0); }
        total += corners[i].radius * t + corners[i].ease;
      }
      free = corners.map((c, i) => long(i) - c.cut - corners[(i + 1) % n].cut);
      for (let i = 0; i < n; i++) { total += free[i]; const miss = edges[i] ? Math.max(0, SHORT + 6 - free[i], free[i] - LONG + 6) : Math.max(0, 25 - free[i]); bad[i] += miss / 80; bad[(i + 1) % n] += miss / 80; }
      R *= metres / total;
    }
    return Math.round((bad.reduce((a, b) => a + b, 0) + (Math.abs(total - metres) > 40 ? Math.abs(total - metres) / 100 : 0)) * 1e6) / 1e6; // rounded: the last digits of sines differ between machines, the road must not
  };
  let score = 1;
  for (let count = !mixed && metres < 13500 ? 0 : Math.floor(wide.filter(Boolean).length / 4); score > 0 && count >= 0; count--) { // a short loop has no room to swing
    swing(count); R = metres / (2 * Math.PI); for (let i = 0; i < n; i++) draw(i); score = judge();
    for (let k = 0; k < 7000 && score > 0; k++) {
      let i = r.int(0, n - 1); for (let t = 0; t < 4 && !bad[i]; t++) i = r.int(0, n - 1); if (r.chance(0.35)) i = (i + (r.chance(0.5) ? 1 : n - 1)) % n;
      const a = shift[i], o = off[i], w = want[i], before = R; draw(i); if (wide[i] && r.chance(0.3)) want[i] = r.range(TIGHT + 60, WIDE);
      const now = judge(); if (now <= score || r.chance(0.002)) score = now; else { shift[i] = a; off[i] = o; want[i] = w; R = before; judge(); }
    }
  }
  if (score > 0) fail('place.expressway', `no course found for this seed at ${metres / 1000} km`, 'try another seed, or a longer road.');

  // Walk along it: the way a car's wheel is turned, not circles glued to lines.
  const pieces: { long: number; k0: number; k1: number }[] = [], stretches: Stretch[] = []; let at = 0;
  for (let i = 0; i < n; i++) {
    const c = corners[(i + 1) % n], k = Math.sign(c.turn) / c.radius, round = Math.max(0, c.radius * Math.abs(c.turn) - c.ease), begin = at; pieces.push({ long: free[i], k0: 0, k1: 0 }, { long: c.ease, k0: 0, k1: k }, { long: round, k0: k, k1: k }, { long: c.ease, k0: k, k1: 0 });
    at += free[i] + c.ease * 2 + round; const last = stretches[stretches.length - 1], edge = edges[i] ? at - (wide[(i + 1) % n] ? 0 : c.ease * 2 + round) : at; // the corner at the end of a long straight belongs to the city
    if (last && last.fast === edges[i]) last.to = edge; else stretches.push({ from: last ? last.to : begin, to: edge, fast: edges[i] });
  }
  stretches[stretches.length - 1].to = at;
  const steps = Math.round(at / 1.2), ds = at / steps, x: number[] = [], z: number[] = []; let th = corners[0].angle, X = px[0] + Math.sin(th) * corners[0].cut, Z = pz[0] - Math.cos(th) * corners[0].cut, piece = 0, done = 0;
  const bend = (d: number): number => { while (piece < pieces.length - 1 && d > done + pieces[piece].long) done += pieces[piece++].long; const p = pieces[piece]; return p.k0 + (p.k1 - p.k0) * Math.min(1, Math.max(0, (d - done) / Math.max(0.01, p.long))); };
  const x0 = X, z0 = Z; for (let i = 0; i < steps; i++) { x.push(X); z.push(Z); const k = bend((i + 0.5) * ds); th += (k * ds) / 2; X += Math.sin(th) * ds; Z -= Math.cos(th) * ds; th += (k * ds) / 2; }
  for (let i = 0; i < steps; i++) { x[i] -= ((X - x0) * i) / steps; z[i] -= ((Z - z0) * i) / steps; }
  return { plan: { x, z, closed: true }, stretches };
}
