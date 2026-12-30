#!/usr/bin/env node
// Works out how hands close round every thing one can hold: the real skin of a man's and of a woman's hand on the real surface of the thing, with the solver that also lays hands on steering wheels (engine/src/vehicles/grip.ts).
//   node library/make/things/fits.ts [id ...]     only these, all others stay as they are
// Writes engine/src/props/fits.ts. Run it after a thing has got another shape or grip; tests/props-things.test.ts measures again and says what lies beside the hand.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { DoubleSide, Matrix4, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import { socketOf } from '../../../engine/src/people/body.ts'; import { palmOf } from '../../../engine/src/people/palm.ts'; import { FITS } from '../../../engine/src/props/fits.ts'; import { GRIPS } from '../../../engine/src/props/grips.ts'; import { THINGS } from '../../../engine/src/props/things/index.ts';
import { FINGERS, type HandSkin, Hold, mirrored, pack, rod, type Thing } from '../../../engine/src/vehicles/grip.ts'; import { lab, read, V } from '../../../tools/moves/bench.ts'; import { LIBRARY, loadThings, propsOn } from '../../../tools/moves/things.ts';

/** Is it a sheet with an edge, and not the skin of a body? */
function open(m: Mesh): boolean {
  const P = m.geometry.attributes.position!, I = m.geometry.index, at = new Map<string, number>(), id = (i: number): number => { const k = `${Math.round(P.getX(i) * 1e4)} ${Math.round(P.getY(i) * 1e4)} ${Math.round(P.getZ(i) * 1e4)}`; let v = at.get(k); if (v === undefined) at.set(k, (v = at.size)); return v; }, edges = new Map<number, number>(); let n = 0;
  for (let t = 0, k = I ? I.count : P.count; t < k; t += 3) { const v = [0, 1, 2].map((j) => id(I ? I.getX(t + j) : t + j)); if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue; for (let j = 0; j < 3; j++) { const a = v[j]!, b = v[(j + 1) % 3]!, key = Math.min(a, b) * 1e6 + Math.max(a, b); edges.set(key, (edges.get(key) ?? 0) + 1); n++; } } let rim = 0; for (const c of edges.values()) if (c === 1) rim++; return rim > n * 0.02;
}
/** Metres from a point to the nearest surface of a thing, negative inside. Only what is near `about` counts. */
export function surfaceOf(o: Object3D, about: Vector3, reach = 0.2): Thing {
  const T: number[] = [], thin: boolean[] = [], N: number[] = [], inv = new Matrix4(), M = new Matrix4(), a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), n = V(0, 0, 0), e = V(0, 0, 0); o.updateMatrixWorld(true); inv.copy(o.matrixWorld).invert();
  o.traverse((x) => { const m = x as Mesh; if (!m.isMesh || !m.geometry.attributes.position || /^(curl|hose|cord|flame)$/.test(m.parent?.name ?? '')) return; M.multiplyMatrices(inv, m.matrixWorld); const P = m.geometry.attributes.position, I = m.geometry.index, two = (m.material as { side?: number }).side === DoubleSide && open(m); for (let t = 0, k = I ? I.count : P.count; t < k; t += 3) { [a, b, c].forEach((v, j) => v.fromBufferAttribute(P, I ? I.getX(t + j) : t + j).applyMatrix4(M)); n.subVectors(b, a).cross(e.subVectors(c, a)); const l = n.length(); if (l < 1e-12) continue; const lo = Math.max(Math.min(a.x, b.x, c.x) - about.x, about.x - Math.max(a.x, b.x, c.x), Math.min(a.y, b.y, c.y) - about.y, about.y - Math.max(a.y, b.y, c.y), Math.min(a.z, b.z, c.z) - about.z, about.z - Math.max(a.z, b.z, c.z)); if (lo > reach) continue; T.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); N.push(n.x / l, n.y / l, n.z / l); thin.push(two); } });
  const G = 0.008, HALF = G * 0.8661, cells = new Map<number, { far: number; list: number[] }>(), q = [0, 0, 0];
  /** Squared distance to a triangle; `q` is where it is nearest. */
  const tri = (i: number, x: number, y: number, z: number): number => {
    const k = i * 9, ax = T[k]!, ay = T[k + 1]!, az = T[k + 2]!, abx = T[k + 3]! - ax, aby = T[k + 4]! - ay, abz = T[k + 5]! - az, acx = T[k + 6]! - ax, acy = T[k + 7]! - ay, acz = T[k + 8]! - az, px = x - ax, py = y - ay, pz = z - az, d1 = abx * px + aby * py + abz * pz, d2 = acx * px + acy * py + acz * pz; let s = 0, t = 0;
    if (!(d1 <= 0 && d2 <= 0)) { const bx = px - abx, by = py - aby, bz = pz - abz, d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz; if (d3 >= 0 && d4 <= d3) s = 1; else { const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) s = d1 / (d1 - d3); else { const cx = px - acx, cy = py - acy, cz = pz - acz, d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz; if (d6 >= 0 && d5 <= d6) t = 1; else { const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) t = d2 / (d2 - d6); else { const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { t = (d4 - d3) / (d4 - d3 + (d5 - d6)); s = 1 - t; } else { const w = 1 / (va + vb + vc); s = vb * w; t = vc * w; } } } } } }
    q[0] = ax + abx * s + acx * t; q[1] = ay + aby * s + acy * t; q[2] = az + abz * s + acz * t; return (x - q[0]) ** 2 + (y - q[1]!) ** 2 + (z - q[2]!) ** 2;
  };
  /** Inside is what lies straight behind the nearest face; beyond the edge of a sheet of paper one is outside, whichever way it looks. */
  const among = (list: readonly number[] | null, x: number, y: number, z: number): number => { let best = 9, high = -9, low = 9, flat = false; for (let j = 0, k = list ? list.length : N.length / 3; j < k; j++) { const i = list ? list[j]! : j, d = tri(i, x, y, z); if (d > best + 1e-9) continue; const s = (x - q[0]!) * N[i * 3]! + (y - q[1]!) * N[i * 3 + 1]! + (z - q[2]!) * N[i * 3 + 2]!; if (d < best - 1e-9) { high = low = s; flat = thin[i]!; } else { high = Math.max(high, s); low = Math.min(low, s); } if (d < best) best = d; } const d = Math.sqrt(best); return flat ? d - 0.0016 : high < 0 && low < -0.6 * d ? -d : d; };
  return (x, y, z) => {
    const i = Math.floor(x / G), j = Math.floor(y / G), k = Math.floor(z / G), key = (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512); let g = cells.get(key); if (!g) { const cx = (i + 0.5) * G, cy = (j + 0.5) * G, cz = (k + 0.5) * G, all = N.length / 3; let least = 9; const d = new Float32Array(all); for (let m = 0; m < all; m++) { d[m] = Math.sqrt(tri(m, cx, cy, cz)); if (d[m]! < least) least = d[m]!; } if (least > HALF + 0.012) g = { far: among(null, cx, cy, cz), list: [] }; else { const list: number[] = []; for (let m = 0; m < all; m++) if (d[m]! <= least + 2 * HALF) list.push(m); g = { far: 9, list }; } cells.set(key, g); } return g.list.length ? among(g.list, x, y, z) : g.far;
  };
}
type V3 = readonly [number, number, number]; export type Way = readonly [along: V3, side: V3, o?: { along?: number; side?: number; ease?: number }];
/** The thumb's way and the side of the thing it lies on, by the kind of hold, in the directions of the grip: x out of the palm for all that lies in the hand, into it for fists; y, z as everywhere. Pens: in those of the hand. */
export const THUMBS: Record<string, Way> = {
  fist: [[-0.75, 0.5, 0.3], [-0.7, -0.6, 0], { along: 40, side: 30 }], cup: [[0.92, 0.25, 0.3], [0.3, 0, -0.95], { along: 30, side: 40 }], flat: [[0.05, -0.35, 0.93], [1, 0, 0], { along: 26, side: 45 }], ball: [[0.75, 0.35, 0.5], [0.2, 0.75, -0.6], { along: 18, side: 24 }], camera: [[0.95, 0.15, 0.1], [0, 0, -1], { along: 26, side: 40 }],
  radio: [[0.6, 0.6, 0.4], [0.3, 0.3, -0.9], { along: 12, side: 20 }], carry: [[0.2, -0.5, 0.75], [1, 0, 0], { along: 14, side: 26 }], sheet: [[0.9, 0.3, 0], [0, 0, -1], { along: 24, side: 50 }], stick: [[0, 0, 1], [0.8, -0.4, 0], { along: 24, side: 30 }], pen: [[-0.85, -0.45, -0.2], [0.6, -0.2, 0.75], { along: 16, side: 20 }],
};
/** Cups that are held by their ear, and how thick that is; the thumb lies on top of it. */
const EARS: Record<string, number> = { mug: 0.0055, mug_tin_red: 0.005, coffee_cup: 0.004, beer_mug: 0.008, thermos: 0.005, candle: 0.0025 }, EAR: Way = [[0.75, 0, 0.6], [0.1, 1, 0], { along: 20, side: 26 }];
/** Where the thumb lies otherwise. */
const OWN: Record<string, Way> = { sandwich: [[0, 0.2, 0.95], [1, 0, 0], { along: 26, side: 45 }] };
/** Taken by the rim: the palm stays outside. */
const RIMS = new Set(['plate_dinner', 'saucer', 'frisbee', 'plank', 'ashtray', 'ring_box']);
/** Bars with much about them that is not in the way of a hand. */
const BARS = new Set(['crutch', 'skipping_rope', 'skipping_rope 2', 'clothes_iron', 'dustpan', 'dish_towel']);
const FIST = /^(club|pole|push|mic|torch|umbrella)$/, least = (h: Hold, part: number): number => (h as unknown as { least(p: number): number }).least(part);
const RAD = Math.PI / 180, MOST = [86, 108, 74].map((x) => x * RAD), RATIOS = [[0.72, 1.1, 0.62], [1, 1, 0.6], [1.35, 0.95, 0.6], [1.8, 0.85, 0.55], [2.6, 0.8, 0.5]];
/** Closes one finger, as Hold.fingers does, but tries how much of it is done by the knuckle and how much by the joints before it, and keeps the way in which all three parts of the finger lie nearest to the thing: a fist round a handle, not a claw. */
function wraps(h: Hold, f: number, press = 0.0006): void {
  const q = h as unknown as { bend(f: number, a: readonly number[]): void; least(part: number, from: number, each: (d: number, x: number, y: number, z: number, k: number) => void): number }, hit = [9, 9, 9], gaps = (x: readonly number[]): number[] => { q.bend(f, x); hit.fill(9); q.least(f, -1, (d, _x, _y, _z, k) => { const j = Math.max(0, k); if (d < hit[j]!) hit[j] = d; }); return hit; }; let best: number[] = [], least = 1e9;
  for (const ratio of RATIOS) {
    const a = [4 * RAD, 10 * RAD, 5 * RAD], b = [0, 0, 0]; let first = 0; const touched = (x: readonly number[]): number => gaps(x).findIndex((d) => d < -press), go = (t: number): void => { for (let k = 0; k < 3; k++) b[k] = k < first ? a[k]! : Math.min(MOST[k]!, a[k]! + t * ratio[k]!); };
    for (let guard = 0; first < 3 && guard < 200; guard++) { go(4 * RAD); const got = touched(b); if (got < 0) { if (b.every((x, k) => x <= a[k]! + 1e-6)) break; for (let k = 0; k < 3; k++) a[k] = b[k]!; continue; } let lo = 0, hi = 4 * RAD, who = got; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; go(m); const w = touched(b); if (w < 0) lo = m; else { hi = m; who = w; } } go(lo); for (let k = 0; k < 3; k++) a[k] = b[k]!; first = Math.max(first, who) + 1; }
    const g = gaps(a), cost = g.reduce((s, d, k) => s + Math.max(0, d - 0.001) ** 2 * [0.6, 1, 1.4][k]!, 0) * 1e6 + (ratio[0]! - 0.72) * 0.6; if (cost < least) { least = cost; best = [...a]; }
  }
  h.closed.bend.set(best, f * 3);
}
/** A pen between thumb, index and middle finger: its shaft over the web of the thumb, its point ahead of the fingertips. In the axes of a right hand: fingers -X, palm -Y, thumb +Z. */
const PEN = ((): Matrix4 => { const z = new Vector3(-0.72, -0.64, -0.3).normalize(), y = new Vector3(0.25, 0.15, 0.95), x = y.clone().cross(z).normalize(); y.crossVectors(z, x); return new Matrix4().makeBasis(x, y, z).setPosition(-0.113, -0.052, 0.02); })();
/** How well a hand lies there: millimetres of the palm, of each fingertip and of the thumb from the surface, and the deepest skin in it. */
export interface Lies { palm: number; tips: number[]; thumb: number; deep: number; moved: number }
/** One hand on one thing. `mark`: the grip in the space of the thing. */
export function solve(skin: HandSkin, thing: Thing, mark: Matrix4, kind: string, way: Way = THUMBS[FIST.test(kind) ? 'fist' : kind] ?? THUMBS.flat!, press = true): { fit: string; lies: Lies } {
  const fine = Object.create(skin) as HandSkin; Object.defineProperty(fine, 'part', { value: skin.part.map((p) => { const n = p.length / 7, step = Math.max(1, Math.round(n / 150)), out: number[] = []; for (let i = 0; i < n; i += step) out.push(...p.subarray(i * 7, i * 7 + 7)); return Float64Array.from(out); }) });
  const h = new Hold(fine, thing), start = mark.clone().multiply((kind === 'pen' ? PEN : socketOf(kind, 'right')).clone().invert()), up = new Vector3().setFromMatrixColumn(start, 1), at = new Vector3().setFromMatrixPosition(start), put = (d: number): void => { h.hand.copy(start).setPosition(at.x + up.x * d, at.y + up.y * d, at.z + up.z * d); }; let moved = 0;
  if (kind !== 'pen' && kind !== 'sheet' && press) { // the palm comes down on it until it touches
    for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) h.closed.bend[f * 3 + k] = 4 * RAD; const palm = (d: number): number => { put(d); let l = least(h, 5); for (let f = 0; f < 4; f++) { const P = fine.part[f]!, far = h as unknown as { far(x: number, y: number, z: number): number }; for (let i = 0; i < P.length; i += 7) if (P[i + 3]! > 0.45) l = Math.min(l, far.far(P[i]!, P[i + 1]!, P[i + 2]!)); } return l; };
    let d = 0.05; while (d > -0.045 && palm(d) > -0.0008) d -= 0.002; if (d > -0.045) { let lo = d, hi = d + 0.002; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (palm(m) > -0.0008) hi = m; else lo = m; } moved = hi; } put(moved);
  } else put(0);
  if (kind === 'pen') { h.closed.bend.set([20, 14, 6, 50, 46, 16, 62, 60, 30, 68, 66, 36].map((x) => x * RAD)); const q = h as unknown as { bend(f: number, a: readonly number[]): void }; for (let t = 20; t < 62; t += 0.5) { const a = [t, t * 0.72, t * 0.24].map((x) => x * RAD); q.bend(0, a); if (least(h, 0) < -0.0006) break; h.closed.bend.set(a, 0); } } else if (kind === 'sheet') h.fingers(); else for (let f = 0; f < 4; f++) wraps(h, f);
  if (/^(flat|sheet|cup|ball|camera|radio)$/.test(kind)) { // a finger that finds nothing goes with the one beside it, a little further
    const tips = h.measure(h.closed).tips, b = h.closed.bend, on = [0, 1, 2, 3].filter((f) => tips[f]! < 0.008); if (on.length) for (let f = 0; f < 4; f++) if (!on.includes(f)) { const n = on.reduce((p, q) => (Math.abs(q - f) < Math.abs(p - f) ? q : p)), more = Math.abs(n - f) * 5 * RAD; for (let k = 0; k < 3; k++) b[f * 3 + k] = Math.min(MOST[k]!, b[n * 3 + k]! + more); }
  }
  const turn = new Matrix4().extractRotation(kind === 'pen' ? start : mark); h.thumb(new Vector3(...way[0]).applyMatrix4(turn), new Vector3(...way[1]).applyMatrix4(turn), way[2]);
  const whole = new Hold(skin, thing); whole.hand.copy(h.hand); const q = whole.measure(h.closed), mm = (x: number): number => Math.round(x * 10000) / 10, off = mark.clone().invert().multiply(h.hand); return { fit: pack({ hand: off, closed: h.closed }), lies: { palm: mm(q.palm), tips: q.tips.map(mm), thumb: mm(q.thumb), deep: mm(q.deep), moved: mm(moved) } };
}
/** Men's and women's hands, by the build of their bones. */
export const HANDS = async (): Promise<Map<string, HandSkin>> => new Map(await Promise.all(['man_denim_jacket', 'woman_cardigan'].map(async (id) => { const s = palmOf(await read(id)); return [s.kind, s] as const; })));
/** Everything that is held, as it comes out of g.props.add, with its marks. */
export async function held(only: readonly string[] = []): Promise<{ key: string; o: Object3D; kind: string; mark: Matrix4; second: boolean }[]> {
  const ids = [...Object.keys(THINGS), ...Object.keys(GRIPS)].filter((id) => !only.length || only.includes(id)), out: { key: string; o: Object3D; kind: string; mark: Matrix4; second: boolean }[] = []; const l = lab(1), { g } = l; g.player = { position: V(0, 0, 6) };
  const can: string[] = []; for (const id of ids) try { await loadThings([id, ...(LIBRARY[id]?.needs ?? [])]); can.push(id); } catch { console.log(`${id}: its model cannot be read here`); } propsOn(g);
  for (const id of can) { const o = g.props.add(id, { solid: false }) as Object3D; o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.updateMatrixWorld(true); const all: [string, Object3D][] = [[id, o]], r = o.userData.receiver as Object3D | undefined; if (r) all.push(['receiver', r]); for (const [key, x] of all) { const kind = (x.userData.hold as string) ?? LIBRARY[id]!.data?.hold; if (!kind || /none|worn|box/.test(kind)) continue; const inv = x.matrixWorld.clone().invert(); for (const n of ['grip', 'grip2'] as const) { const m = x.getObjectByName(n); if (!m || (n === 'grip2' && !(x.userData.handling?.two && kind !== 'carry'))) continue; out.push({ key: n === 'grip' ? key : `${key} 2`, o: x, kind, mark: inv.clone().multiply(m.matrixWorld), second: n === 'grip2' }); } } }
  return out;
}
/** Solves one of them for one hand; the other hand's mark is solved in a mirror. */
export function lay(skin: HandSkin, x: Awaited<ReturnType<typeof held>>[number]): { fit: string; lies: Lies } {
  const at = new Vector3().setFromMatrixPosition(x.mark), inv = x.mark.clone().invert(), p = new Vector3(), ear = x.kind === 'cup' && Object.hasOwn(EARS, x.key) ? rod(EARS[x.key]!, 0.03) : null, bar = x.kind === 'carry' || BARS.has(x.key) ? rod((x.o.userData.handling?.radius as number | undefined) ?? 0.009, 0.07) : null, near: Thing = bar ?? ear ? (a, b, c) => { p.set(a, b, c).applyMatrix4(inv); return bar ? bar(p.x, p.y, p.z) : ear!(p.x, p.z, p.y); } : surfaceOf(x.o, at); /* of what hangs from the fingers, and of a mug that is held by its ear, only the handle counts: they go through under it */ return x.second ? solve(skin, (a, b, c) => near(-a, b, c), mirrored(x.mark), x.kind, OWN[x.key]) : solve(skin, near, x.mark, x.kind, ear ? EAR : OWN[x.key], !RIMS.has(x.key));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv.slice(2), all: Record<string, string> = only.length ? { ...FITS } : {}, hands = await HANDS(), t0 = performance.now(), list = await held(only); let n = 0;
  for (const x of list) for (const [build, skin] of hands) { const { fit, lies } = lay(skin, x); all[`${build} ${x.key}`] = fit; n++; const bad = lies.deep < -4 || lies.tips.filter((t) => t > 8).length > 2 || lies.thumb > 12 || Math.abs(lies.moved) > 20; console.log(`${bad ? '!' : ' '} ${`${build} ${x.key}`.padEnd(28)} ${x.kind.padEnd(8)} palm ${lies.palm} tips ${lies.tips.join(' ')} thumb ${lies.thumb} deep ${lies.deep} moved ${lies.moved}`); }
  const file = path.resolve(import.meta.dirname, '../../../engine/src/props/fits.ts'); fs.writeFileSync(file, `// Written by library/make/things/fits.ts: how hands close round every thing. 31 numbers of 16 bits each, see vehicles/grip.ts.\nexport const FITS: Record<string, string> = {\n${Object.keys(all).sort().map((k) => `  '${k}': '${all[k]}',`).join('\n')}\n};\n`); console.log(n, 'fits', (fs.statSync(file).size / 1024).toFixed(0), 'KB', ((performance.now() - t0) / 1000).toFixed(0), 's', FINGERS.length);
}
