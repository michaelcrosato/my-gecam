import type { BufferGeometry } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { choose } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import type { Dent, VehicleData } from './car.ts';
import type { VehicleModel } from './load.ts';

const { positionGeometry, normalGeometry, mx_noise_float, smoothstep, float, vec3, mix, clamp, max, dot } = TSL as any;

/** What became of a vehicle that nobody looks after any more. */
export const WEARS = { rusty: 'years in a field: chalky paint, holes along the sills, blind windows, flat tyres', burnt: 'one night of fire: bare rusty metal, ash, no glass, rims on the ground', crashed: 'one big accident: nose pushed in, cracked glass' } as const;
export type Wear = keyof typeof WEARS;
export const wearOf = (x: unknown, where: string): Wear | null => { if (x === undefined || x === null) return null; if (!((x as string) in WEARS)) choose(where, 'wear', x as string, WEARS as any); return x as Wear; };

/** Turns the material of a healthy vehicle into that of an old one: colour, roughness, metalness. `skin` = outer sheet metal. */
export function aged(how: Wear, c: any, r: any, m: any, skin: boolean): { color: any; rough: any; metal: any } {
  if (how === 'crashed') return { color: c, rough: r, metal: m };
  const p = positionGeometry, wide = mx_noise_float(p.mul(1.7)), mid = mx_noise_float(p.mul(6.5)), fine = mx_noise_float(p.mul(27)), rust = mix(vec3(0.05, 0.02, 0.011), vec3(0.2, 0.078, 0.032), clamp(mid.mul(0.75).add(fine.mul(0.6)).add(0.52), 0, 1));
  if (how === 'burnt') { // soot where it smouldered, white ash where it burnt out, and bare metal that rusted overnight
    const soot = mix(vec3(0.012), vec3(0.3, 0.285, 0.26), smoothstep(0.3, 0.95, mid.mul(0.8).add(fine.mul(0.55)).add(normalGeometry.y.mul(0.22)).add(0.12))), bare = skin ? smoothstep(-0.32, 0.12, wide.add(fine.mul(0.35)).add(mid.mul(0.25))) : smoothstep(0.1, 0.5, wide.add(fine.mul(0.35)));
    return { color: mix(soot, rust, bare), rough: float(0.94), metal: float(0) };
  }
  const low = smoothstep(0.75, 0.2, p.y), t = wide.mul(0.42).add(mid.mul(0.34)).add(fine.mul(0.2)).add(low.mul(0.42)).add(smoothstep(0.8, 1, normalGeometry.y).mul(0.12)), eaten = smoothstep(skin ? 0.3 : 0.42, skin ? 0.4 : 0.6, t), rim = smoothstep(0.16, 0.3, t), grey = dot(c, vec3(0.3, 0.6, 0.1)), chalk = mix(c, vec3(grey).mul(0.85).add(0.07), skin ? 0.42 : 0.2);
  return { color: mix(mix(chalk, chalk.mul(vec3(0.72, 0.5, 0.36)), rim), rust, eaten), rough: mix(max(r, skin ? 0.52 : 0.6), float(0.95), eaten), metal: m.mul(float(1).sub(rim)) };
}

/** The same model without what the fire took. Shares everything else. */
export function agedModel(how: Wear, model: VehicleModel): VehicleModel {
  if (how !== 'burnt') return model; const parts = new Map(model.parts); for (const k of ['glass', 'far_glass', 'mirror_in', 'mirror_l', 'mirror_r', 'steering']) parts.delete(k);
  for (const k of ['wheel', 'wheel_rear']) { const g = parts.get(k); if (g) parts.set(k, rimOnly(g)); }
  return { ...model, parts };
}
const RIM = 0.7;
function rimOnly(g: BufferGeometry): BufferGeometry {
  const c = g.clone(), a = c.attributes.position.array as Float32Array; let R = 0; for (let i = 0; i < a.length; i += 3) R = Math.max(R, Math.hypot(a[i + 1], a[i + 2]));
  for (let i = 0; i < a.length; i += 3) { const r = Math.hypot(a[i + 1], a[i + 2]), k = r > R * RIM ? (R * RIM) / r : 1; a[i] *= r > R * RIM ? 0.86 : 1; a[i + 1] *= k; a[i + 2] *= k; } c.computeBoundingSphere(); return c;
}
/** Down on its rims, or on flat tyres. */
export function agedData(how: Wear, d: VehicleData): VehicleData {
  const k = how === 'burnt' ? RIM : how === 'rusty' ? 0.84 : 1; if (k === 1) return d;
  return { ...d, wheels: Object.fromEntries(Object.entries(d.wheels).map(([n, w]) => [n, [w[0], w[1], w[2], w[3] * k, w[4]]])) as VehicleData['wheels'] };
}
/** The dents it already has. */
export function blows(how: Wear, d: VehicleData, r: Random): Dent[] {
  const o = d.outline, half = Math.max(...o.half), s = r.chance(0.5) ? 1 : -1, y = (d.body.lo[1] + d.body.hi[1]) * 0.42, at = (x: number, y: number, z: number, nx: number, nz: number, speed: number): Dent => ({ x, y, z, nx, ny: 0, nz, speed });
  const side = (z: number, speed: number, q = s): Dent => at(q * half, y * r.range(0.8, 1.3), z, -q, r.range(-0.2, 0.2), speed);
  if (how === 'crashed') return [at(s * half * r.range(0.35, 0.8), y, o.from, -s * 0.25, 1, r.range(15, 21)), at(-s * half * 0.5, y * 1.2, o.from, 0, 1, r.range(7, 11)), side(o.from * r.range(0.2, 0.6), r.range(6, 10))];
  if (how === 'burnt') return [at(s * half * 0.6, y, o.from, 0, 1, r.range(6, 13)), side(0.3, r.range(5, 9)), side(o.to * 0.6, r.range(5, 8), -s), at(-s * half * 0.4, y, o.to, 0, -1, r.range(5, 9))];
  return [side(o.from * 0.7, r.range(4, 7)), side(o.to * 0.5, r.range(4, 6), -s), at(0, y, o.to, 0, -1, r.range(3, 6))];
}
