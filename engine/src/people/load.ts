import { type BufferGeometry, Matrix4, type Mesh, type MeshStandardMaterial, Quaternion, type SkinnedMesh, type Texture, Vector3 } from 'three/webgpu';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { aside, asideModule, type Asked } from '../core/aside.ts';
import { Assets, type LibraryItem } from '../core/assets.ts';
import { pictured, reader } from '../props/load.ts';
import type { BlobBody } from './blobs.ts';
import { type Clip, inflate, readPack } from './clips.ts';
import { type AnyMaterial, cloth, eye, forRays, fur, glasses, hair, hide, lining, skin } from './look.ts';
import { furOver, furTexture } from './fur.ts';
import { J, JOINTS, N, PARENT, Skeleton80 } from './rig.ts';
import { Meaning } from './moves/meaning.ts';
import { geometryOf, joinShapes, type Shape, shapeOf, shapesAside, tidy } from './shape.ts';
import { painted, type Shell, shell } from './shell.ts';
import { unpack } from './unpack.ts';
import text from './unpack.text.ts';

export interface Part { name: string; geometry: BufferGeometry; material: AnyMaterial; morphs: string[]; /** Hair that hangs below the chin and swings. */ loose?: boolean }
/** A person of the library, ready to be put into the world any number of times. */
export interface Prototype {
  item: LibraryItem;
  id: string;
  sex: 'm' | 'f';
  child: boolean;
  age: number;
  wear: string;
  height: number;
  hip: number;
  /** Offsets of the joints from their parents. */
  rest: Float32Array;
  /** Inverse bind matrices, 16 numbers each, and the same as objects for the ray world. */
  inverse: Float32Array;
  inverses: Matrix4[];
  parts: Part[];
  /** One light body for rays: shadows, mirrors, bounced light. */
  rays: { geometry: BufferGeometry; materials: MeshStandardMaterial[]; names: string[]; inverses: Matrix4[] } | null;
  /** What shows between the blobs of somebody made of them, where cloth is pulled apart. */
  lining: { geometry: BufferGeometry; material: AnyMaterial } | null;
  /** The light body as it was modelled, arms held out, with its pieces. */
  far: { shape: Shape; ranges: [number, number][]; names: string[]; maps: (Texture | null)[]; orm: (Texture | null)[] };
  dye: { share: number[]; mean: (number[] | null)[]; suit: boolean } | null;
  /** Made of blobs instead of the parts above, see blobs.ts; and how thick the trunk is, which the arms must keep off. */
  blobs: (BlobBody & Pick<Shell, 'trunk'>) | null;
}

/** Phones draw 324 lines: pictures of half the size look the same there and take a quarter of the memory. */
async function halve(t: Texture): Promise<void> {
  const i = await pictured(t); if (i.width < 512) return;
  t.image = await createImageBitmap(i, { resizeWidth: i.width >> 1, resizeHeight: i.height >> 1, resizeQuality: 'medium', colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); t.needsUpdate = true; i.close?.();
}

/** Where the eyes are, from the joint of the head, and how large that head is beside a grown-up's: what a recorder must know that hides it. */
export function eyesOf(p: Pick<Prototype, 'rest'>): { eyes: Vector3; size: number } { const r = p.rest, a = J.leftEye * 3, b = J.rightEye * 3, eyes = new Vector3((r[a] + r[b]) / 2, (r[a + 1] + r[b + 1]) / 2, (r[a + 2] + r[b + 2]) / 2); return { eyes, size: eyes.z / 0.086 }; }
/** A creature has nobody's face, and who wears a mask has hidden his own. */
export const secret = (p: Pick<Prototype, 'item'>): boolean => p.item.data?.eyes === undefined && !p.item.data?.masked;
/** Parts that belong to a face, if somebody wants it hidden. */
export const FACE = /^(head|eyes|hair|glasses)$/;
let gltf: GLTFLoader | null = null;
export async function readPerson(item: LibraryItem, bytes: Uint8Array<ArrayBuffer>): Promise<Prototype> {
  gltf ??= reader();
  await MeshoptDecoder.ready;
  const g = await gltf.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, item.id), meshes = new Map<string, SkinnedMesh>();
  let info: any = {};
  g.scene.traverse((o) => { if ((o as Mesh).isMesh) meshes.set(o.name.replace(/^mesh_/, ''), o as SkinnedMesh); if (o.userData.hip) info = o.userData; });
  const any = meshes.get('head') ?? meshes.values().next().value!, sk = any.skeleton, order = JOINTS.map((n) => sk.bones.findIndex((b) => b.name === n)), rest = new Float32Array(N * 3), inverse = new Float32Array(N * 16), inverses: Matrix4[] = [];
  JOINTS.forEach((_, i) => {
    const b = sk.bones[order[i]], m = sk.boneInverses[order[i]].clone(), e = m.elements;
    if (i) b.position.toArray(rest, i * 3);
    for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) e[k] /= info.unit ?? 2; // positions are unpacked to metres below
    inverses.push(m); m.toArray(inverse, i * 16);
  });
  const parts: Part[] = [], far: { name: string; shape: Shape; map: Texture | null; orm: Texture | null }[] = [], phone = typeof navigator !== 'undefined' && /Android|Mobile/i.test(navigator.userAgent);
  if (phone) { const all = new Set<Texture>(); for (const m of meshes.values()) { const x = m.material as MeshStandardMaterial; for (const t of [x.map, x.normalMap, x.roughnessMap]) if (t) all.add(t); } await Promise.all([...all].map(halve)); }
  // The long work on the shapes goes first, on all of them at once.
  const made = new Map<string, AnyMaterial>(), shaped = (fn: 'near' | 'far' | 'upright', s: Shape) => shapesAside(fn, s.P.length, () => [[s]]).result, shapes = new Map([...meshes].map(([name, m]) => {
    const s = shapeOf(m.geometry, info.unit ?? 2, Object.entries(m.morphTargetDictionary ?? {}).sort((a, b) => a[1] - b[1]).map((e) => e[0]));
    return [name, name === 'far_hair' ? tidy({ ...s, M: {} }) : name.startsWith('far_') ? shaped('far', { ...s, M: {} }) : /^(hair|glasses|eyes)$/.test(name) ? s : shaped(phone ? 'upright' : 'near', s)] as const;
  }));
  for (const [name, m] of meshes) {
    const src = m.material as MeshStandardMaterial, maps = { color: src.map!, normal: src.normalMap, orm: src.roughnessMap }, fine = (await shapes.get(name))!;
    for (const t of [maps.color, maps.normal, maps.orm]) if (t) t.anisotropy = 4;
    if (name.startsWith('far_')) { far.push({ name: name.slice(4), shape: fine, map: maps.color, orm: maps.orm }); continue; }
    const kind = name === 'cloth' || name === 'gear' ? 'cloth' : name;
    let mat = made.get(name);
    if (!mat) { mat = item.data?.fur && /^(cloth|skin|head)$/.test(kind) ? hide(maps) : kind === 'cloth' ? cloth(maps, name === 'gear' ? 0.25 : 0.55) : kind === 'eyes' ? eye(maps, item.data?.eyes) : kind === 'hair' ? hair(maps) : kind === 'glasses' ? glasses(maps) : skin(maps); mat.name = `${item.id} ${name}`; mat.userData.ground = 'flesh'; if (FACE.test(name)) mat.userData.surface = { ...mat.userData.surface, face: true }; made.set(name, mat); }
    const loose = name === 'hair' && loosen(fine, rest);
    parts.push({ name, geometry: geometryOf(fine), material: mat, morphs: Object.keys(fine.M), loose });
  }
  const all = joinShapes(far.map((f) => f.shape));
  if (item.data?.fur) parts.push({ name: 'fur', geometry: await furOver(all.ranges.map(([a, n]) => ({ ...all.shape, I: all.shape.I.slice(a, a + n) })), (n) => new Vector3().setFromMatrixPosition(inverses[JOINTS.indexOf(n)].clone().invert()), phone ? 0.5 : 1), material: fur(await furTexture()), morphs: [] });
  const d = item.data ?? {};
  return {
    item, id: item.id, sex: info.sex ?? 'm', child: !!d.child, age: d.age ?? 35, wear: d.wear ?? 'civil', height: info.height, hip: info.hip, rest, inverse, inverses, parts, dye: info.dye ?? null,
    rays: null, lining: null, blobs: null,
    far: { shape: all.shape, ranges: all.ranges, names: far.map((f) => f.name), maps: far.map((f) => f.map), orm: far.map((f) => f.orm) },
  };
}
const HANDS = new Set(JOINTS.map((_, i) => i).filter((i) => /Hand|Thumb|Index|Middle|Ring|Little/.test(JOINTS[i])));
const far = asideModule('soft', text, { unpack });
/** Somebody made of blobs. No model is needed: what rays meet and what a far crowd shows is made from the blobs themselves. */
export async function readSoft(item: LibraryItem, bytes: Uint8Array<ArrayBuffer>): Promise<Prototype> {
  const { body, inside } = await far('unpack', bytes.byteLength * 3, () => { const b = bytes.slice(); return [[b, item.id], [b.buffer]]; }, 1).result.catch(() => unpack(bytes, item.id)); // what is wrong with a file is said here, in plain words
  return softPerson(item, body, painted(inside));
}
export function softPerson(item: LibraryItem, b: BlobBody, own: Shell = shell(b.cloud, b.at)): Prototype {
  const d = item.data ?? {}, { shape, ranges, maps, orm } = own, I: number[] = []; for (let t = ranges[0][0]; t < ranges[0][0] + ranges[0][1]; t += 3) { const v = shape.I.subarray(t, t + 3); if (!v.some((i) => HANDS.has(shape.J[i * 4]))) I.push(...v); } // through spread fingers one sees the wall
  return {
    item, id: item.id, sex: b.sex, child: !!d.child, age: d.age ?? 35, wear: d.wear ?? 'civil', height: b.height, hip: b.hip, rest: b.rest, inverse: b.inverse, inverses: JOINTS.map((_, i) => new Matrix4().fromArray(b.inverse, i * 16)), parts: [],
    dye: { share: own.share, mean: b.mean, suit: !!d.suit }, rays: null, lining: { geometry: geometryOf({ ...shape, I: Uint32Array.from(I) }), material: lining({ color: maps[0], orm: orm[0] }) }, blobs: { ...b, trunk: own.trunk }, far: { shape: own.shape, ranges: own.ranges, names: own.names, maps: own.maps, orm: own.orm },
  };
}

/** The joint that moves the tips of long hair: hair has no use for the tongue. */
export const TIPS = J.tongue;
/** Hands the lower part of long hair over to the swinging joint. Says whether there is any. */
function loosen(s: Shape, rest: Float32Array): boolean {
  const k = new Skeleton80(rest); k.solve(); const top = k.P[J.head * 3 + 1], n = s.P.length / 3; let low = 0; for (let i = 0; i < n; i++) low = Math.min(low, s.P[i * 3 + 1] - top); if (low > -0.12) return false;
  for (let i = 0; i < n; i++) { const u = Math.min(1, Math.max(0, (top - 0.01 - s.P[i * 3 + 1]) / 0.2)), w = u * u * (3 - 2 * u); if (!w) continue; let m = 0, sum = 0; for (let c = 1; c < 4; c++) if (s.W[i * 4 + c] < s.W[i * 4 + m]) m = c; for (let c = 0; c < 4; c++) if (c !== m) sum += s.W[i * 4 + c]; for (let c = 0; c < 4; c++) s.W[i * 4 + c] = c === m ? w : (s.W[i * 4 + c] / (sum || 1)) * (1 - w); s.J[i * 4 + m] = TIPS; }
  return true;
}

/** What the red of a body's roughness picture says, in thirds: skin and gear that keep their colour, top, trousers, shoes. */
export const GARMENTS = ['body', 'top', 'trousers', 'shoes'];
/** The garment of each of `n / 3` triangles from index `from` on; null where nobody can read pictures. */
function worn(s: Shape, [from, n]: readonly [number, number], t: Texture | null): Uint8Array | null {
  const i = t?.image as any; let d: ArrayLike<number> | null = i?.data ?? null, w: number = i?.width ?? 0, h: number = i?.height ?? 0; if (!w) return null;
  if (!d && typeof OffscreenCanvas !== 'undefined') { const c = new OffscreenCanvas((w = 256), (h = 256)), x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingEnabled = false; x.drawImage(i, 0, 0, w, h); d = x.getImageData(0, 0, w, h).data; } if (!d) return null;
  const at = (v: number, m: number) => Math.min(m - 1, Math.max(0, Math.floor(v * m))); return Uint8Array.from({ length: n / 3 }, (_, k) => { let u = 0, v = 0; for (let c = 0; c < 3; c++) { const q = s.I[from + k * 3 + c] * 2; u += s.U[q] / 3; v += s.U[q + 1] / 3; } return Math.round((d![(at(v, h) * w + at(u, w)) * 4] / 255) * 3); });
}

/** Poses the light body has to fit into: [clip for men, clip for women, seconds into it]. The first is the one it is cut in. */
export const FITS: [string, string, number][] = [['m_idle_neutral_01', 'f_idle_neutral_01', 0], ['m_idle_look_around_01', 'f_idle_look_around_01', 2], ['m_idle_waiting_01', 'f_idle_waiting_01', 3], ['idle_arms_folded', 'idle_arms_folded', 0], ['idle_hands_in_pockets', 'idle_hands_in_pockets', 0], ['m_gestic_presentation_left_01', 'f_gestic_shrug_01', 1.5], ['m_wave_01', 'f_wave_01', 1.2], ['m_drink_drinking', 'm_drink_drinking', 1.5], ['m_sit_chair_idle_neutral_01', 'f_sit_chair_idle_neutral_01', 0], ['m_walk_neutral', 'f_walk_neutral', 0.1], ['m_walk_neutral', 'f_walk_neutral', 0.4], ['m_walk_neutral', 'f_walk_neutral', 0.75], ['m_run_neutral', 'f_run_neutral', 0.15], ['m_run_neutral', 'f_run_neutral', 0.45]];
/** The bones of the light body, as many as light can tell apart. Everything else goes with the nearest of them. */
export const SOLID = ['hips', 'spine', 'chest', 'upperChest', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'].map((n) => J[n]);
const PIECE = JOINTS.map((_, i) => { let j = i; while (!SOLID.includes(j)) j = PARENT[j]; return SOLID.indexOf(j); });
/**
 * The light body of people made of blobs stays as thick as one sees them, or light would come through between arms and trunk: rays that leave such people look twice at what is near (`leaveTo` in
 * light/trace.ts). Only what would stand out by more than this somewhere is drawn in by the rest. Hands are too thin for that.
 */
const SPARE = 0.012, HAND = SOLID.map((j) => /Hand$/.test(JOINTS[j]));
/** How far a piece may be cut down before a limb would vanish: hands and faces little, coats more. */
const DEEPEST = SOLID.map((j) => (/Hand/.test(JOINTS[j]) ? 0.008 : JOINTS[j] === 'head' ? 0.012 : /LowerArm|Foot/.test(JOINTS[j]) ? 0.022 : /UpperArm|LowerLeg/.test(JOINTS[j]) ? 0.03 : 0.045));

/** How somebody stands, in the pose his light body is cut in and in all it has to fit into: matrices of his joints, and of the pieces. */
function posesOf(p: Prototype, clips: ReadonlyMap<string, Clip>): { poses: [standing: Float32Array, others: [joints: Float32Array, pieces: Float32Array][]]; inverses: Matrix4[] } {
  const [standing, ...rest] = FITS.map((f) => { const c = clips.get(p.sex === 'f' ? f[1] : f[0])!, k = new Skeleton80(p.rest); k.q.fill(0); k.hips.fill(0); c.sample(f[2], 1, k.q); c.hips(f[2], 1, p.hip, k.hips); k.solve(); return k; });
  const place = (k: Skeleton80, j: number) => new Matrix4().compose(new Vector3().fromArray(k.P, j * 3), new Quaternion().fromArray(k.Q, j * 4), new Vector3(1, 1, 1)), inverses = SOLID.map((j) => place(standing, j).invert());
  return { poses: [matrices(standing, p.inverse), rest.map((k) => [matrices(k, p.inverse), Float32Array.from(SOLID.flatMap((j, i) => place(k, j).multiply(inverses[i]).elements))])], inverses };
}
/** The long part of it. It uses nothing from outside: helpers do it while a game starts (core/aside.ts). */
export function fitCore() {
  /** Bends a shape by joint matrices on the processor. */
  function skinned(s: Pick<Shape, 'P' | 'N' | 'J' | 'W'>, m: Float32Array): { P: Float32Array; N: Float32Array } {
    const n = s.P.length / 3, P = new Float32Array(n * 3), O = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = s.P[i * 3], y = s.P[i * 3 + 1], z = s.P[i * 3 + 2], u = s.N[i * 3], v = s.N[i * 3 + 1], t = s.N[i * 3 + 2];
      for (let k = 0; k < 4; k++) { const w = s.W[i * 4 + k]; if (!w) continue; const e = s.J[i * 4 + k] * 16; for (let a = 0; a < 3; a++) { P[i * 3 + a] += w * (m[e + a] * x + m[e + 4 + a] * y + m[e + 8 + a] * z + m[e + 12 + a]); O[i * 3 + a] += w * (m[e + a] * u + m[e + 4 + a] * v + m[e + 8 + a] * t); } }
      const l = Math.hypot(O[i * 3], O[i * 3 + 1], O[i * 3 + 2]) || 1; for (let a = 0; a < 3; a++) O[i * 3 + a] /= l;
    }
    return { P, N: O };
  }
  /** The skin as it stands, and for every point of it the bone whose piece stays closest to it in all other poses, and how far that still sticks out. `piece`: which piece each joint belongs to. */
  function fitted(shape: Pick<Shape, 'P' | 'N' | 'J' | 'W'>, standing: Float32Array, others: readonly [joints: Float32Array, pieces: Float32Array][], piece: readonly number[]): { P: Float32Array; N: Float32Array; main: Uint8Array; stuck: Float32Array } {
    const s = skinned(shape, standing), { P } = s, n = P.length / 3, main = new Uint8Array(n), stuck = new Float32Array(n), fits = others.map(([joints, m]) => ({ real: skinned(shape, joints).P, m }));
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], u = s.N[i * 3], v = s.N[i * 3 + 1], t = s.N[i * 3 + 2]; let least = 1e9;
      for (let c = 0; c < 4; c++) {
        if (shape.W[i * 4 + c] < 0.04) continue; const j = piece[shape.J[i * 4 + c]], e = j * 16; let far = 0, out = 0;
        for (const { real, m } of fits) { let d2 = 0, o = 0; for (let a = 0; a < 3; a++) { const d = m[e + a] * x + m[e + 4 + a] * y + m[e + 8 + a] * z + m[e + 12 + a] - real[i * 3 + a]; d2 += d * d; o += d * (m[e + a] * u + m[e + 4 + a] * v + m[e + 8 + a] * t); } if (d2 > far) far = d2; if (o > out) out = o; }
        if (far < least) { least = far; main[i] = j; stuck[i] = out; }
      }
    }
    return { P, N: s.N, main, stuck };
  }
  return { skinned, fitted };
}
export const { skinned, fitted } = fitCore();
const fitAside = aside('fits', fitCore), fits = new WeakMap<Prototype, ReturnType<typeof posesOf> & { job: Asked<ReturnType<typeof fitted>>; here: ReturnType<typeof fitted> | null }>();
/** He will stand somewhere soon. Gives a word when all is ready for it, or when nobody waits for that any more. */
async function askStandIn(p: Prototype, clips: ReadonlyMap<string, Clip>): Promise<unknown> {
  if (p.rays || fits.has(p)) return fits.get(p)?.job.result.catch(() => {}); const { P, N, J, W } = p.far.shape, how = posesOf(p, clips), it = { ...how, here: null as ReturnType<typeof fitted> | null, job: fitAside('fitted', P.length * 10, () => [[{ P, N, J, W }, ...how.poses, PIECE]]) }; fits.set(p, it); return it.job.result.then((r) => { it.here = r; }, () => {});
}

/**
 * The body rays meet: one rigid piece per bone, cut in the pose people are in most of the time. The real skin bends smoothly
 * and pieces do not, so each point is drawn in by as much as it would stick out in everyday poses: a sleeve never shades itself.
 */
export function standIn(p: Prototype, clips: ReadonlyMap<string, Clip>): NonNullable<Prototype['rays']> {
  if (p.rays) return p.rays;
  const { shape, ranges, names, maps } = p.far, n = shape.P.length / 3, ahead = fits.get(p), { poses, inverses } = ahead ?? posesOf(p, clips), { P, N, main, stuck } = ahead?.here ?? (ahead?.job.cancel(), fitted(shape, ...poses, PIECE)); fits.delete(p);
  names.forEach((name, k) => { if (name === 'hair') return; for (const i of new Set(shape.I.subarray(ranges[k][0], ranges[k][0] + ranges[k][1]))) { const j = main[i], out = stuck[i], spare = p.blobs && !HAND[j] ? SPARE : 0, d = !p.blobs ? Math.min(DEEPEST[j], out + 0.003) : spare ? Math.max(0, Math.min(DEEPEST[j], out - spare)) : 0; stuck[i] = out - d - spare; for (let a = 0; a < 3; a++) P[i * 3 + a] -= N[i * 3 + a] * d; } });
  // Light must get into an open mouth: the stand-in has no lips.
  const head = names.indexOf('head'), I = shape.I.slice(), lips = (i: number) => { let w = 0; for (let k = 0; k < 4; k++) if (/lip|tongue|MouthCorner/i.test(JOINTS[shape.J[i * 4 + k]])) w += shape.W[i * 4 + k]; return w; };
  if (head >= 0) for (let t = ranges[head][0]; t < ranges[head][0] + ranges[head][1]; t += 3) if (lips(I[t]) + lips(I[t + 1]) + lips(I[t + 2]) > 1.1) I[t + 1] = I[t + 2] = I[t];
  names.forEach((name, k) => { if (name !== 'hair') for (let t = ranges[k][0]; t < ranges[k][0] + ranges[k][1]; t += 3) if (Math.max(stuck[I[t]], stuck[I[t + 1]], stuck[I[t + 2]]) > 0.01) I[t + 1] = I[t + 2] = I[t]; }); // fits nowhere: better a hole than a black patch
  const W = new Float32Array(n * 4), B = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { B[i * 4] = main[i]; W[i * 4] = 1; } // one bone per point
  // Every garment is a piece of its own, so that a mirror shows trousers in the colour of the trousers.
  const list = names.map((name, k) => ({ name, range: ranges[k], map: maps[k] })), b = names.indexOf('body'), kinds = b < 0 ? null : worn(shape, ranges[b], p.far.orm[b]);
  if (kinds) { const [a, n] = ranges[b], was = I.slice(a, a + n), split: typeof list = []; let o = a; for (let c = 0; c < 4; c++) { const from = o; kinds.forEach((k, t) => { if (k === c) { I.set(was.subarray(t * 3, t * 3 + 3), o); o += 3; } }); if (o > from) split.push({ name: GARMENTS[c], range: [from, o - from], map: maps[b] }); } list.splice(b, 1, ...split); }
  return (p.rays = { geometry: geometryOf({ ...shape, I, J: B, W, P, N }, list.map((l) => l.range)), names: list.map((l) => l.name), inverses, materials: list.map((l) => forRays(l.map, { skin: l.name === 'head', cut: l.name === 'hair' ? 0.75 : undefined })) });
}
/** Joint matrices times inverse binds, 16 numbers each. */
export function matrices(sk: Skeleton80, inverse: Float32Array): Float32Array {
  const out = new Float32Array(N * 16), a = new Matrix4(), b = new Matrix4(), one = new Vector3(1, 1, 1), v = new Vector3(), q = new Quaternion();
  for (let i = 0; i < N; i++) a.compose(v.fromArray(sk.P, i * 3), q.fromArray(sk.Q, i * 4), one).multiply(b.fromArray(inverse, i * 16)).toArray(out, i * 16);
  return out;
}
let registered = false;
/** Teaches the asset library what people and movements are. */
export function registerLoaders(): void {
  if (registered) return;
  registered = true;
  Assets.loader('person', async (item, get) => (item.files.blobs ? readSoft(item, await get('blobs')) : readPerson(item, await get('model'))));
  Assets.loader('meanings', async (_item, get): Promise<Meaning> => new Meaning(await inflate(await get('data')))); // for a search in everyday words: moves/search.ts
  Assets.loader('motions', async (item, get): Promise<Clip[]> => (item.files['data'] ? readPack(await inflate(await get('data'))) : [])); // one without a file is only there to be named in the credits: a clip of another pack was joined with one of his
  Assets.whenAll((ready) => { const clips = new Map<string, Clip>(), people: Prototype[] = []; for (const v of ready.values()) if (Array.isArray(v)) { if (v[0]?.sample) for (const c of v as Clip[]) clips.set(c.name, c); } else if ((v as Prototype | null)?.far?.shape) people.push(v as Prototype); return FITS.every((f) => clips.has(f[0]) && clips.has(f[1])) ? Promise.all(people.map((p) => askStandIn(p, clips))) : undefined; });
}
