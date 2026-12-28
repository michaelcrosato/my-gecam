import { type MeshStandardMaterial, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { P3 } from './flight-kit.ts';
import { fixed } from '../render/still-draws.ts';

const { clamp, exp, float, length, materialColor, materialRoughness, max, min, mix, mx_noise_float, normalGeometry, positionGeometry, smoothstep, vec3, vec4 } = TSL as any;
const COPIED = ['name', 'color', 'map', 'bumpMap', 'bumpScale', 'normalMap', 'normalScale', 'roughness', 'roughnessMap', 'metalness', 'metalnessMap', 'emissive', 'emissiveMap', 'emissiveIntensity', 'side', 'userData'] as const;

export interface Weathering {
  /** 0 fresh from the shop .. 1 has worked outdoors for years. */
  dirt: number;
  /** Mouths of the exhausts; the air blows their soot backwards. */
  exhausts: readonly P3[];
  /** Oil that leaks from a piston engine: where its cowling begins, how far back it gets, and the height of the lower half. */
  oil?: { front: number; length: number; y: number };
  /** Where the origin of the aircraft lies in the frame of the painted model. */
  at?: P3;
  seed: number;
}
/**
 * Paint that has flown: soot behind the exhausts, thin streaks of dirt and oil drawn backwards by the air, a grimy belly, chips where
 * the air meets the edges, a top bleached by the sun. Takes over colour, picture and surface of the material it is given.
 */
export function weathered(m: MeshStandardMaterial, o: Weathering): MeshStandardMaterial {
  const w = new MeshStandardNodeMaterial() as any; for (const k of COPIED) if ((m as any)[k] !== undefined) w[k] = (m as any)[k];
  // What differs from one aircraft to the next is a uniform, so that all of a kind share one shader.
  const at = (q: readonly number[]) => fixed(new Vector3(q[0], q[1], q[2])), p = positionGeometry.sub(at(o.at ?? [0, 0, 0])), n = normalGeometry, how = fixed(o.dirt), s = fixed((o.seed % 97) * 1.7), wide = mx_noise_float(p.mul(vec3(1.9, 1.9, 0.8)).add(s)), mid = mx_noise_float(p.mul(5.5).add(s));
  // Fine lines run with the air, front to back, and begin at seams and rivets.
  const line = mx_noise_float(vec3(p.x.mul(34), p.y.mul(34), p.z.mul(1.1)).add(s)), runs = smoothstep(0.12, 0.62, line).mul(smoothstep(-0.35, 0.45, wide)), under = smoothstep(-0.85, 0.05, n.y).oneMinus(), belly = under.mul(mid.mul(0.35).add(0.5));
  let soot: any = float(0);
  for (const e of o.exhausts) { const q = p.sub(at(e)), d = q.z, r = length(q.xy), wander = mx_noise_float(vec3(p.x.mul(7), p.y.mul(7), p.z.mul(1.4))).mul(0.05); soot = max(soot, smoothstep(-0.02, 0.22, d).mul(exp(d.max(0).mul(-0.42))).mul(smoothstep(d.max(0).mul(0.05).add(0.05), d.max(0).mul(0.1).add(0.24), r.add(wander)).oneMinus())); }
  let oil: any = float(0); if (o.oil) { const f = at([o.oil.front, o.oil.length, o.oil.y]), d = p.z.sub(f.x).div(f.y); oil = smoothstep(0, 0.06, d).mul(smoothstep(0.35, 1, d).oneMinus()).mul(smoothstep(f.z.sub(0.12), f.z.add(0.28), p.y).oneMinus()).mul(smoothstep(-0.05, 0.4, line.add(mid.mul(0.5)))); }
  const film = clamp(runs.mul(0.34).add(belly.mul(0.42)), 0, 0.8).mul(how), black = clamp(soot.mul(0.88).add(oil.mul(0.6)), 0, 0.92).mul(how.mul(0.55).add(0.45));
  // Bare metal shows where stones and rain hit: edges that face forward.
  const chips = smoothstep(0.55, 0.9, n.z.negate()).mul(smoothstep(0.32, 0.42, mx_noise_float(p.mul(21).add(s)).add(mid.mul(0.25)))).mul(how.mul(0.9));
  const bleach = smoothstep(0.35, 0.95, n.y).mul(wide.mul(0.4).add(0.6)).mul(how.mul(0.24)), c = materialColor.rgb, grey = c.dot(vec3(0.3, 0.6, 0.1)), sunny = mix(c, vec3(grey, grey, grey).mul(0.55).add(c.mul(0.45)).mul(1.12).add(0.015), bleach);
  w.colorNode = vec4(mix(mix(mix(sunny, vec3(0.31, 0.31, 0.3), chips), vec3(0.075, 0.064, 0.05), film), vec3(0.016, 0.014, 0.012), black), 1);
  w.roughnessNode = min(mix(mix(materialRoughness, float(0.86), max(film, bleach)), mix(float(0.82), float(0.36), oil), black), 1);
  return w as MeshStandardMaterial;
}
